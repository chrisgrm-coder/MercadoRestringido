import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AddCartItemInput,
  type CartDto,
  MAX_CART_ITEM_QUANTITY,
  MAX_CART_ITEMS,
} from '@mr/contracts';
import { isCurrencyCode, Money } from '@mr/money';
import { Clock } from '../../../shared/clock/clock.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { DEFAULT_DEPARTMENT } from '../../../shared/site/colombia.js';
import { deliveryEstimate, freeShippingFrom } from '../../../shared/site/shipping.js';
import { type CartLineFacts, cartLineKey, CatalogReader } from '../../catalog/index.js';
import { IdentityReader } from '../../identity/index.js';
import { ShippingQuoter } from '../../shipping/index.js';
import { type CartLine, lineStatus, priceCart } from '../domain/cart.js';

/** Who is shopping: a signed-in user, a guest with a cart cookie, or both (just signed in). */
export interface CartOwner {
  userId?: string | undefined;
  guestToken?: string | undefined;
}

/** A cart line to buy, as the checkout takes it. */
export interface CheckoutLine {
  listingId: string;
  variationId: string | null;
  quantity: number;
}

export interface CartChange {
  cart: CartDto;
  /** A new guest cart was opened: the caller must set this token as the cart cookie. */
  newGuestToken?: string;
}

interface CartItemRow {
  id: string;
  listingId: string;
  variationId: string | null;
  quantity: number;
  unitPriceMinor: bigint;
  currency: string;
  addedAt: Date;
}

const EMPTY_CART: CartDto = {
  packages: [],
  itemCount: 0,
  subtotal: null,
  shipping: null,
  total: null,
  shippingTo: { state: DEFAULT_DEPARTMENT, estimated: true },
};

/**
 * The shopping cart. Guests get one too (found by the token in their cookie): browsing and
 * filling a cart never ask for an account. The first cart request after signing in moves the
 * guest's items into the user's cart.
 *
 * Mutations lock the cart row, so two concurrent "add" calls never create the same line twice.
 * Prices and stock are read from the catalog on every view; the cart only keeps a price
 * snapshot to tell the shopper when a price has changed.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly catalog: CatalogReader,
    private readonly identity: IdentityReader,
    private readonly shipping: ShippingQuoter,
  ) {}

  async view(owner: CartOwner): Promise<CartDto> {
    const cartId = await this.findCartId(owner);
    return cartId ? this.render(cartId, owner) : EMPTY_CART;
  }

  /** Every unit in the cart, available or not (header badge). */
  async count(owner: CartOwner): Promise<number> {
    const cartId = await this.findCartId(owner);
    if (!cartId) return 0;
    const sum = await this.prisma.client.cartItem.aggregate({
      where: { cartId },
      _sum: { quantity: true },
    });
    return sum._sum.quantity ?? 0;
  }

  /** Adds units of a listing; adding one already in the cart raises its quantity. */
  async add(owner: CartOwner, input: AddCartItemInput): Promise<CartChange> {
    const listing = await this.catalog.purchasable(input.listingId, undefined, input.variationId);
    if (owner.userId && listing.sellerId === owner.userId) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'cannot_buy_own_listing',
        'You cannot buy your own listing.',
      );
    }
    const variationId = listing.variation?.id ?? null;

    const { cartId, newGuestToken } = await this.openCart(owner);
    await this.prisma.client.$transaction(async (tx) => {
      await lockCart(tx, cartId);
      const existing = await tx.cartItem.findFirst({
        where: { cartId, listingId: listing.id, variationId },
      });
      const quantity = (existing?.quantity ?? 0) + input.quantity;
      checkQuantity(quantity, listing.availableQuantity);
      const now = this.clock.now();
      if (existing) {
        await tx.cartItem.update({
          where: { id: existing.id },
          data: { quantity, unitPriceMinor: listing.price.amount, addedAt: now },
        });
      } else {
        const lines = await tx.cartItem.count({ where: { cartId } });
        if (lines >= MAX_CART_ITEMS) {
          throw new DomainProblem(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'cart_full',
            `A cart holds at most ${MAX_CART_ITEMS} different items.`,
          );
        }
        await tx.cartItem.create({
          data: {
            cartId,
            listingId: listing.id,
            variationId,
            quantity,
            unitPriceMinor: listing.price.amount,
            currency: listing.price.currency,
            addedAt: now,
          },
        });
      }
      await tx.cart.update({ where: { id: cartId }, data: { updatedAt: now } });
    });
    const cart = await this.render(cartId, owner);
    return newGuestToken ? { cart, newGuestToken } : { cart };
  }

  /** Sets the quantity of a line; the price snapshot is refreshed. */
  async updateQuantity(owner: CartOwner, itemId: string, quantity: number): Promise<CartDto> {
    const cartId = await this.requireCartId(owner);
    const item = await this.requireItem(cartId, itemId);
    const listing = await this.catalog.purchasable(item.listingId, undefined, item.variationId);
    checkQuantity(quantity, listing.availableQuantity);
    await this.prisma.client.$transaction(async (tx) => {
      await lockCart(tx, cartId);
      const updated = await tx.cartItem.updateMany({
        where: { id: itemId, cartId },
        data: { quantity, unitPriceMinor: listing.price.amount },
      });
      if (updated.count === 0) throw cartItemNotFound();
      await tx.cart.update({ where: { id: cartId }, data: { updatedAt: this.clock.now() } });
    });
    return this.render(cartId, owner);
  }

  async remove(owner: CartOwner, itemId: string): Promise<CartDto> {
    const cartId = await this.requireCartId(owner);
    const deleted = await this.prisma.client.cartItem.deleteMany({ where: { id: itemId, cartId } });
    if (deleted.count === 0) throw cartItemNotFound();
    return this.render(cartId, owner);
  }

  /**
   * What checking out the cart buys: every available line, newest first. Unavailable lines are
   * left behind; a line with less stock than its quantity must be fixed first
   * (409 `cart_needs_review`), and a cart with nothing to buy answers 409 `cart_empty`.
   */
  async checkoutLines(userId: string): Promise<CheckoutLine[]> {
    const cartId = await this.findCartId({ userId });
    const items = cartId
      ? await this.prisma.client.cartItem.findMany({
          where: { cartId },
          orderBy: { addedAt: 'desc' },
        })
      : [];
    const facts = await this.catalog.cartLines(items);
    const lines: CheckoutLine[] = [];
    for (const item of items) {
      const fact = facts.get(cartLineKey(item));
      if (!fact) continue;
      const status = lineStatus({ ...fact, quantity: item.quantity });
      if (status === 'insufficient_stock') {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'cart_needs_review',
          'Some items of your cart have less stock than you chose. Review your cart.',
        );
      }
      if (status === 'unavailable') continue;
      lines.push({
        listingId: item.listingId,
        variationId: item.variationId,
        quantity: item.quantity,
      });
    }
    if (lines.length === 0) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'cart_empty',
        'There is nothing in your cart that can be bought.',
      );
    }
    return lines;
  }

  /**
   * Takes what was just bought out of the buyer's cart, inside the payment's transaction. A
   * line bought in full goes away; if the buyer raised its quantity meanwhile, the rest stays.
   */
  async removePurchased(tx: Tx, userId: string, bought: readonly CheckoutLine[]): Promise<void> {
    const cart = await tx.cart.findUnique({ where: { ownerId: userId }, select: { id: true } });
    if (!cart || !(await lockCart(tx, cart.id))) return;
    for (const line of bought) {
      const item = await tx.cartItem.findFirst({
        where: { cartId: cart.id, listingId: line.listingId, variationId: line.variationId },
      });
      if (!item) continue;
      if (item.quantity > line.quantity) {
        await tx.cartItem.update({
          where: { id: item.id },
          data: { quantity: item.quantity - line.quantity },
        });
      } else {
        await tx.cartItem.delete({ where: { id: item.id } });
      }
    }
  }

  /**
   * The cart to read, or null when there is none. A signed-in user who still sends a guest
   * cookie gets the guest's items merged into their own cart first.
   */
  private async findCartId(owner: CartOwner): Promise<string | null> {
    if (owner.userId) {
      if (owner.guestToken) await this.mergeGuestCart(owner.userId, owner.guestToken);
      const cart = await this.prisma.client.cart.findUnique({
        where: { ownerId: owner.userId },
        select: { id: true },
      });
      return cart?.id ?? null;
    }
    if (!owner.guestToken) return null;
    const cart = await this.prisma.client.cart.findUnique({
      where: { guestToken: owner.guestToken },
      select: { id: true },
    });
    return cart?.id ?? null;
  }

  private async requireCartId(owner: CartOwner): Promise<string> {
    const cartId = await this.findCartId(owner);
    if (!cartId) throw cartItemNotFound();
    return cartId;
  }

  private async requireItem(cartId: string, itemId: string): Promise<CartItemRow> {
    const item = await this.prisma.client.cartItem.findFirst({ where: { id: itemId, cartId } });
    if (!item) throw cartItemNotFound();
    return item;
  }

  /** The cart to write to, opening one if needed (a guest gets a new cookie token). */
  private async openCart(owner: CartOwner): Promise<{ cartId: string; newGuestToken?: string }> {
    const existing = await this.findCartId(owner);
    if (existing) return { cartId: existing };
    const now = this.clock.now();
    if (owner.userId) {
      const cart = await this.prisma.client.cart.upsert({
        where: { ownerId: owner.userId },
        create: { ownerId: owner.userId, createdAt: now, updatedAt: now },
        update: {},
        select: { id: true },
      });
      return { cartId: cart.id };
    }
    const guestToken = randomBytes(32).toString('base64url');
    const cart = await this.prisma.client.cart.create({
      data: { guestToken, createdAt: now, updatedAt: now },
      select: { id: true },
    });
    return { cartId: cart.id, newGuestToken: guestToken };
  }

  /**
   * Moves a guest cart's items into the user's cart, then deletes the guest cart. Lines that
   * are in both add up (capped at the per-item limit); the user's own listings are dropped,
   * and so are lines past the cart's size limit. Safe to run twice: the second finds no cart.
   */
  private async mergeGuestCart(userId: string, guestToken: string): Promise<void> {
    const guest = await this.prisma.client.cart.findUnique({
      where: { guestToken },
      include: { items: { orderBy: { addedAt: 'asc' } } },
    });
    if (!guest) return;
    const facts = await this.catalog.cartLines(guest.items);
    const now = this.clock.now();
    await this.prisma.client.$transaction(async (tx) => {
      // Take the guest cart first: a concurrent merge waits here, then finds it gone.
      if (!(await lockCart(tx, guest.id))) return;
      const target = await tx.cart.upsert({
        where: { ownerId: userId },
        create: { ownerId: userId, createdAt: now, updatedAt: now },
        update: { updatedAt: now },
        select: { id: true },
      });
      await lockCart(tx, target.id);
      const mine = await tx.cartItem.findMany({ where: { cartId: target.id } });
      let lines = mine.length;
      for (const item of guest.items) {
        if (facts.get(cartLineKey(item))?.sellerId === userId) continue;
        const same = mine.find(
          (m) => m.listingId === item.listingId && m.variationId === item.variationId,
        );
        if (same) {
          await tx.cartItem.update({
            where: { id: same.id },
            data: { quantity: Math.min(same.quantity + item.quantity, MAX_CART_ITEM_QUANTITY) },
          });
        } else if (lines < MAX_CART_ITEMS) {
          await tx.cartItem.update({ where: { id: item.id }, data: { cartId: target.id } });
          lines++;
        }
      }
      await tx.cart.delete({ where: { id: guest.id } });
    });
  }

  private async render(cartId: string, owner: CartOwner): Promise<CartDto> {
    const items = await this.prisma.client.cartItem.findMany({ where: { cartId } });
    if (items.length === 0) return EMPTY_CART;
    const facts = await this.catalog.cartLines(items);

    const lines: (CartLine & { item: CartItemRow; facts: CartLineFacts })[] = [];
    for (const item of items) {
      const fact = facts.get(cartLineKey(item));
      if (!fact) continue; // the listing no longer exists
      if (!isCurrencyCode(item.currency)) continue;
      lines.push({
        id: item.id,
        sellerId: fact.sellerId,
        quantity: item.quantity,
        availableQuantity: fact.availableQuantity,
        sellable: fact.sellable,
        unitPrice: fact.price,
        snapshotPrice: Money.of(item.unitPriceMinor, item.currency),
        addedAt: item.addedAt,
        item,
        facts: fact,
      });
    }
    if (lines.length === 0) return EMPTY_CART;

    const shippingTo = await this.shipping.destinationFor(owner.userId);
    const zones = await this.shipping.zones(
      [...new Set(lines.map((line) => line.sellerId))],
      shippingTo.state,
    );
    const priced = priceCart(lines, (sellerId) => zones.get(sellerId)!);
    const now = this.clock.now();
    const sellers = await this.identity.publicProfiles(priced.packages.map((p) => p.sellerId));
    return {
      packages: priced.packages.map((pkg) => ({
        seller: { id: pkg.sellerId, nickname: sellers.get(pkg.sellerId)?.nickname ?? 'USER' },
        items: pkg.lines.map(({ line, status, subtotal, priceChanged }) => ({
          id: line.id,
          listingId: line.item.listingId,
          variationId: line.item.variationId,
          variationLabel: line.facts.variationLabel,
          title: line.facts.title,
          pictureUrl: line.facts.pictureUrl,
          quantity: line.quantity,
          availableQuantity: Math.max(line.availableQuantity, 0),
          status,
          unitPrice: line.unitPrice.toJSON(),
          previousUnitPrice: priceChanged ? line.snapshotPrice.toJSON() : null,
          subtotal: subtotal.toJSON(),
        })),
        subtotal: pkg.subtotal.toJSON(),
        shipping: pkg.shipping.toJSON(),
        total: pkg.total.toJSON(),
        freeShippingFrom: freeShippingFrom(pkg.subtotal.currency).toJSON(),
        missingForFreeShipping: pkg.missingForFreeShipping?.toJSON() ?? null,
        estimatedDelivery: pkg.lines.some((line) => line.billableQuantity > 0)
          ? deliveryEstimate(now, pkg.zone).toISOString()
          : null,
      })),
      itemCount: priced.itemCount,
      subtotal: priced.totals?.subtotal.toJSON() ?? null,
      shipping: priced.totals?.shipping.toJSON() ?? null,
      total: priced.totals?.total.toJSON() ?? null,
      shippingTo,
    };
  }
}

/** Row lock on a cart for the rest of the transaction; false if the cart is gone. */
async function lockCart(tx: Tx, cartId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM ordering.carts WHERE id = ${cartId}::uuid FOR UPDATE`;
  return rows.length > 0;
}

function checkQuantity(quantity: number, available: number): void {
  if (quantity > MAX_CART_ITEM_QUANTITY) {
    throw new DomainProblem(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'cart_quantity_limit',
      `You can buy at most ${MAX_CART_ITEM_QUANTITY} units of an item.`,
    );
  }
  if (quantity > available) {
    throw new DomainProblem(
      HttpStatus.CONFLICT,
      'out_of_stock',
      'There is not enough stock for that quantity.',
    );
  }
}

function cartItemNotFound(): DomainProblem {
  return new DomainProblem(
    HttpStatus.NOT_FOUND,
    'cart_item_not_found',
    'That item is not in your cart.',
  );
}
