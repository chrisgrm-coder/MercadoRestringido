import { HttpStatus, Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type {
  CheckoutQuoteDto,
  PaymentResultDto,
  PayPurchaseInput,
  PlacePurchaseInput,
  PurchaseDto,
  PurchaseStatus,
} from '@mr/contracts';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import type { ShippingZone } from '../../../shared/site/colombia.js';
import { deliveryEstimate } from '../../../shared/site/shipping.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { CatalogReader, installmentPlan, type PurchasableListing } from '../../catalog/index.js';
import { AddressService } from '../../identity/index.js';
import { type AddressSnapshot, ShipmentService, ShippingQuoter } from '../../shipping/index.js';
import {
  PAYMENT_UPDATED,
  type PaymentOutcome,
  PaymentService,
  type PaymentUpdatedPayload,
} from '../../payments/index.js';
import { priceOrder } from '../domain/order.js';
import {
  chargeInFlight,
  installmentOptions,
  orderStatusFor,
  planPurchase,
} from '../domain/purchase.js';
import { CartService, type CheckoutLine } from './cart.service.js';
import { OrderQueryService, purchaseNotFound } from './order-query.service.js';
import {
  ORDER_PAID,
  type OrderPaidPayload,
  PURCHASE_PAID,
  type PurchasePaidPayload,
} from './ordering-events.js';
import {
  type LockedPurchase,
  lineKey,
  lockPurchase,
  PurchaseExpiryService,
} from './purchase-expiry.service.js';

type ChargeStart =
  | { kind: 'charge'; total: Money; description: string; token: Date }
  | { kind: 'paid' }
  | { kind: 'expired' }
  | { kind: 'busy' }
  | { kind: 'installments' };

/**
 * Checkout: "Buy now" and the cart both place a purchase (one pack per seller, one order per
 * item) and pay it with a single payment.
 *
 * - Placing reserves every unit right away, in one transaction: all or nothing. Rows are always
 *   locked in the same order (listing, then variation), so two buyers racing for the same
 *   listings wait for each other instead of deadlocking, and nobody gets the last unit twice.
 * - The reservation lasts until `expiresAt` (CHECKOUT_RESERVATION_MINUTES of simulated time).
 *   A rejected payment keeps it, so the buyer can retry; an unpaid purchase then expires and
 *   gives the stock back (PurchaseExpiryService).
 * - One charge at a time per purchase: the row is marked `charging_since` before calling the
 *   PSP, so a second attempt (another tab, another key) gets 409 `payment_in_progress`
 *   instead of a second charge. A retry with the same Idempotency-Key replays the outcome.
 * - A pending payment (`CONT`) puts the purchase in `payment_pending`: no other attempt is
 *   allowed and the reservation does not expire until the PSP's webhook settles it
 *   (`payments.payment_updated`).
 * - Approval, the sales count, the cart clean-up and the paid events commit together.
 */
@Injectable()
export class PurchaseService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly catalog: CatalogReader,
    private readonly addresses: AddressService,
    private readonly payments: PaymentService,
    private readonly carts: CartService,
    private readonly expiry: PurchaseExpiryService,
    private readonly orders: OrderQueryService,
    private readonly bus: EventBus,
    private readonly shipping: ShippingQuoter,
    private readonly shipments: ShipmentService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe<PaymentUpdatedPayload>(
      PAYMENT_UPDATED,
      'ordering.settle_notified_payment',
      (event) => this.settleNotified(event.payload),
    );
  }

  /**
   * Price breakdown for buying one listing ("Buy now"), before choosing the address: shipping
   * is quoted to the buyer's default one, or to the capital.
   */
  async quote(
    buyerId: string,
    listingId: string,
    quantity: number,
    variationId?: string,
  ): Promise<CheckoutQuoteDto> {
    const listing = await this.catalog.purchasable(listingId, undefined, variationId);
    const shippingTo = await this.shipping.destinationFor(buyerId);
    const zones = await this.shipping.zones([listing.sellerId], shippingTo.state);
    const zone = zones.get(listing.sellerId)!;
    const pricing = priceOrder(listing.price, quantity, zone);
    return {
      listingId: listing.id,
      variationId: listing.variation?.id ?? null,
      variationLabel: listing.variation?.label ?? null,
      title: listing.title,
      pictureUrl: listing.pictureUrl,
      quantity,
      availableQuantity: listing.availableQuantity,
      unitPrice: listing.price.toJSON(),
      subtotal: pricing.subtotal.toJSON(),
      shipping: pricing.shipping.toJSON(),
      total: pricing.total.toJSON(),
      shippingTo,
      estimatedDelivery: deliveryEstimate(this.clock.now(), zone).toISOString(),
    };
  }

  async place(buyerId: string, input: PlacePurchaseInput): Promise<PurchaseDto> {
    const requested: CheckoutLine[] =
      input.from === 'cart'
        ? await this.carts.checkoutLines(buyerId)
        : [
            {
              listingId: input.listing!.listingId,
              variationId: input.listing!.variationId ?? null,
              quantity: input.listing!.quantity,
            },
          ];
    const address = input.addressId
      ? await this.addresses.get(buyerId, input.addressId)
      : await this.addresses.create(buyerId, input.newAddress!);
    const { isDefaultShipping: _default, ...shippingAddress } = address;

    const purchaseId = await this.prisma.client.$transaction(async (tx) => {
      const now = this.clock.now();
      // A new cart checkout replaces an unpaid earlier one, so its stock is not held twice.
      if (input.from === 'cart') await this.replaceOpenCartPurchases(tx, buyerId);

      const listings = new Map<string, PurchasableListing>();
      for (const line of [...requested].sort((a, b) => lineKey(a).localeCompare(lineKey(b)))) {
        const listing = await this.catalog.purchasable(line.listingId, tx, line.variationId);
        if (listing.sellerId === buyerId) {
          throw new DomainProblem(
            HttpStatus.CONFLICT,
            'cannot_buy_own_listing',
            'You cannot buy your own listing.',
          );
        }
        await this.catalog.reserveStock(tx, listing.id, line.quantity, listing.variation?.id);
        listings.set(lineKey(line), listing);
      }

      const zones = await this.shipping.zones(
        [...new Set([...listings.values()].map((listing) => listing.sellerId))],
        address.state,
      );
      const plan = planPurchase(
        requested.map((line) => {
          const listing = listings.get(lineKey(line))!;
          return {
            listing,
            sellerId: listing.sellerId,
            unitPrice: listing.price,
            quantity: line.quantity,
          };
        }),
        (sellerId) => zones.get(sellerId)!,
      );
      const currency = plan.total.currency;
      // Interest-free installments only when every item offers them (Premium listings).
      const allPremium = [...listings.values()].every((l) => l.listingType === 'premium');
      const maxInstallments = allPremium ? (installmentPlan(plan.total)?.count ?? 1) : 1;
      const purchase = await tx.purchase.create({
        data: {
          buyerId,
          status: 'pending_payment',
          source: input.from === 'cart' ? 'cart' : 'buy_now',
          subtotalMinor: plan.subtotal.amount,
          shippingMinor: plan.shipping.amount,
          totalMinor: plan.total.amount,
          currency,
          shippingAddress,
          expiresAt: new Date(now.getTime() + this.env.CHECKOUT_RESERVATION_MINUTES * 60_000),
          maxInstallments,
          createdAt: now,
        },
        select: { id: true },
      });
      for (const pack of plan.packs) {
        const { id: packId } = await tx.pack.create({
          data: {
            purchaseId: purchase.id,
            buyerId,
            sellerId: pack.sellerId,
            subtotalMinor: pack.subtotal.amount,
            shippingMinor: pack.shipping.amount,
            totalMinor: pack.total.amount,
            currency,
            shippingZone: pack.zone,
            createdAt: now,
          },
          select: { id: true },
        });
        for (const order of pack.orders) {
          const { listing, quantity } = order.line;
          await tx.order.create({
            data: {
              purchaseId: purchase.id,
              packId,
              buyerId,
              sellerId: listing.sellerId,
              listingId: listing.id,
              variationId: listing.variation?.id ?? null,
              variationLabel: listing.variation?.label ?? null,
              status: 'pending_payment',
              title: listing.title,
              pictureUrl: listing.pictureUrl,
              unitPriceMinor: listing.price.amount,
              quantity,
              shippingMinor: order.shipping.amount,
              totalMinor: order.total.amount,
              saleFeeMinor: listing.unitSaleFee.multiply(quantity).amount,
              currency,
              shippingAddress,
              createdAt: now,
              history: { create: { status: 'pending_payment', at: now } },
            },
          });
        }
      }
      return purchase.id;
    });
    return this.orders.getPurchase(buyerId, purchaseId);
  }

  async pay(
    buyerId: string,
    purchaseId: string,
    card: PayPurchaseInput,
    idempotencyKey: string,
  ): Promise<PaymentResultDto> {
    // A replayed request (double click, network retry) gets its first answer, never a charge.
    const previous = await this.payments.previousOutcome(purchaseId, buyerId, idempotencyKey);
    if (previous) return this.result(previous, await this.statusOf(buyerId, purchaseId));

    const start = await this.prisma.client.$transaction(async (tx): Promise<ChargeStart> => {
      const row = await lockPurchase(tx, purchaseId, buyerId);
      if (!row) throw purchaseNotFound();
      if (row.status === 'paid') return { kind: 'paid' };
      if (row.status === 'expired') return { kind: 'expired' };
      if (row.status === 'payment_pending' || chargeInFlight(row.chargingSince, row.dbNow)) {
        return { kind: 'busy' };
      }
      if (this.clock.now() >= row.expiresAt) {
        await this.expiry.expireLocked(tx, row.id, 'Reservation expired');
        return { kind: 'expired' };
      }
      if (!isCurrencyCode(row.currency)) throw new Error(`Unsupported currency ${row.currency}`);
      const total = Money.of(row.totalMinor, row.currency);
      const offered = installmentOptions(total, row.maxInstallments).map((o) => o.count);
      if (!offered.includes(card.installments)) return { kind: 'installments' };
      await tx.purchase.update({
        where: { id: row.id },
        data: { chargingSince: row.dbNow, status: 'pending_payment' },
      });
      if (row.status === 'payment_rejected') {
        await this.setOrders(tx, row.id, 'pending_payment', 'Payment retried');
      }
      const titles = await tx.order.findMany({
        where: { purchaseId: row.id },
        select: { title: true },
        orderBy: { createdAt: 'asc' },
      });
      const description =
        titles.length > 1 ? `${titles[0]!.title} (+${titles.length - 1})` : titles[0]!.title;
      return {
        kind: 'charge',
        total,
        description,
        token: row.dbNow,
      };
    });

    if (start.kind === 'paid') {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'order_already_paid',
        'This purchase is already paid.',
      );
    }
    if (start.kind === 'expired') {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'checkout_expired',
        'The reservation of this purchase expired and its stock went back. Start again.',
      );
    }
    if (start.kind === 'installments') {
      throw new DomainProblem(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'installments_not_available',
        'This number of installments is not offered for this purchase.',
      );
    }
    if (start.kind === 'busy') {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'payment_in_progress',
        'Another payment of this purchase is being processed. Wait for its result.',
      );
    }

    let outcome: PaymentOutcome;
    try {
      outcome = await this.payments.chargePurchase({
        purchaseId,
        payerId: buyerId,
        amount: start.total,
        description: start.description,
        card: {
          number: card.cardNumber,
          holderName: card.holderName,
          expiry: card.expiry,
          securityCode: card.securityCode,
        },
        installments: card.installments,
        idempotencyKey,
      });
    } catch (error) {
      // Nothing was charged (PSP down, key reused): let the next attempt in right away.
      await this.prisma.client.purchase.updateMany({
        where: { id: purchaseId, chargingSince: start.token },
        data: { chargingSince: null },
      });
      throw error;
    }
    return this.result(outcome, await this.settle(buyerId, purchaseId, start.token, outcome));
  }

  /** Applies a charge outcome, once, if this attempt still owns the purchase. */
  private async settle(
    buyerId: string,
    purchaseId: string,
    token: Date,
    outcome: PaymentOutcome,
  ): Promise<PurchaseStatus> {
    return this.prisma.client.$transaction(async (tx) => {
      const row = await lockPurchase(tx, purchaseId, buyerId);
      if (!row) throw purchaseNotFound();
      const owned = row.chargingSince?.getTime() === token.getTime();
      if (!owned || row.status !== 'pending_payment') return row.status as PurchaseStatus;

      // A webhook may have settled a pending charge before its answer got here.
      const current = await this.payments.currentStatus(outcome.paymentId);
      const status = current === 'processing' ? outcome.status : current;
      if (status === 'approved') return this.markPaid(tx, row);
      if (status === 'rejected') return this.markRejected(tx, row, outcome.statusDetail);

      await tx.purchase.update({
        where: { id: purchaseId },
        data: { status: 'payment_pending', chargingSince: null },
      });
      await this.setOrders(
        tx,
        purchaseId,
        'payment_pending',
        `Payment pending (${outcome.statusDetail ?? 'waiting for the provider'})`,
      );
      return 'payment_pending';
    });
  }

  /** The PSP settled a pending payment (its webhook): apply it, once. */
  private async settleNotified(payload: PaymentUpdatedPayload): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      const row = await lockPurchase(tx, payload.purchaseId, payload.payerId);
      // Anything else was already settled (the charge's own answer, or a repeated event).
      if (!row || row.status !== 'payment_pending') return;
      if (payload.status === 'approved') await this.markPaid(tx, row);
      else await this.markRejected(tx, row, payload.statusDetail);
    });
  }

  /** The stock stays reserved until the purchase expires: the buyer may retry. */
  private async markRejected(
    tx: Tx,
    row: LockedPurchase,
    statusDetail: string | null,
  ): Promise<PurchaseStatus> {
    await tx.purchase.update({
      where: { id: row.id },
      data: { status: 'payment_rejected', chargingSince: null },
    });
    await this.setOrders(
      tx,
      row.id,
      'payment_rejected',
      `Payment rejected (${statusDetail ?? 'unknown reason'})`,
    );
    return 'payment_rejected';
  }

  private async markPaid(tx: Tx, row: LockedPurchase): Promise<PurchaseStatus> {
    const purchaseId = row.id;
    const buyerId = row.buyerId;
    const now = this.clock.now();
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { status: 'paid', paidAt: now, chargingSince: null },
    });
    const orders = await tx.order.findMany({
      where: { purchaseId },
      orderBy: { createdAt: 'asc' },
    });
    for (const order of [...orders].sort((a, b) => lineKey(a).localeCompare(lineKey(b)))) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'paid',
          paidAt: now,
          history: { create: { status: 'paid', note: 'Payment approved', at: now } },
        },
      });
      await this.catalog.recordSale(tx, order.listingId, order.quantity, order.variationId);
    }
    const titled = orders.map((order) => ({
      order,
      // The emails name what was bought, variation included.
      title: order.variationLabel ? `${order.title} (${order.variationLabel})` : order.title,
    }));
    for (const { order, title } of titled) {
      await this.outbox.append<OrderPaidPayload>(tx, {
        type: ORDER_PAID,
        aggregate: `order:${order.id}`,
        payload: {
          orderId: order.id,
          purchaseId,
          buyerId,
          sellerId: order.sellerId,
          title,
          quantity: order.quantity,
          ...orderAmounts(order),
        },
      });
    }
    await this.openShipments(tx, purchaseId, titled);
    await this.outbox.append<PurchasePaidPayload>(tx, {
      type: PURCHASE_PAID,
      aggregate: `purchase:${purchaseId}`,
      payload: {
        purchaseId,
        buyerId,
        total: { amount: row.totalMinor.toString(), currency: row.currency },
        items: titled.map(({ order, title }) => ({
          orderId: order.id,
          sellerId: order.sellerId,
          title,
          quantity: order.quantity,
        })),
      },
    });
    if (row.source === 'cart') {
      await this.carts.removePurchased(tx, buyerId, orders);
    }
    return 'paid';
  }

  /** One package per pack, in the same transaction as the payment. */
  private async openShipments(
    tx: Tx,
    purchaseId: string,
    orders: { order: { id: string; packId: string; quantity: number }; title: string }[],
  ): Promise<void> {
    const purchase = await tx.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      include: { packs: { orderBy: { id: 'asc' } } },
    });
    for (const pack of purchase.packs) {
      await this.shipments.create(tx, {
        packId: pack.id,
        purchaseId,
        buyerId: pack.buyerId,
        sellerId: pack.sellerId,
        zone: pack.shippingZone as ShippingZone,
        destination: purchase.shippingAddress as unknown as AddressSnapshot,
        items: orders
          .filter(({ order }) => order.packId === pack.id)
          .map(({ order, title }) => ({ orderId: order.id, title, quantity: order.quantity })),
      });
    }
  }

  /** Expires the buyer's unpaid cart purchases (not one being charged right now). */
  private async replaceOpenCartPurchases(tx: Tx, buyerId: string): Promise<void> {
    const open = await tx.purchase.findMany({
      where: { buyerId, source: 'cart', status: { in: ['pending_payment', 'payment_rejected'] } },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    for (const { id } of open) {
      const row = await lockPurchase(tx, id, buyerId);
      if (!row || (row.status !== 'pending_payment' && row.status !== 'payment_rejected')) continue;
      if (chargeInFlight(row.chargingSince, row.dbNow)) continue;
      await this.expiry.expireLocked(tx, id, 'Replaced by a new checkout');
    }
  }

  private async setOrders(
    tx: Tx,
    purchaseId: string,
    status: PurchaseStatus,
    note: string,
  ): Promise<void> {
    const orderStatus = orderStatusFor(status);
    const orders = await tx.order.findMany({ where: { purchaseId }, select: { id: true } });
    for (const { id } of orders) {
      await tx.order.update({
        where: { id },
        data: {
          status: orderStatus,
          history: { create: { status: orderStatus, note, at: this.clock.now() } },
        },
      });
    }
  }

  private async statusOf(buyerId: string, purchaseId: string): Promise<PurchaseStatus> {
    const row = await this.prisma.client.purchase.findFirst({
      where: { id: purchaseId, buyerId },
      select: { status: true },
    });
    if (!row) throw purchaseNotFound();
    return row.status as PurchaseStatus;
  }

  private result(outcome: PaymentOutcome, purchaseStatus: PurchaseStatus): PaymentResultDto {
    return {
      paymentId: outcome.paymentId,
      status: outcome.status,
      statusDetail: outcome.statusDetail,
      purchaseStatus,
    };
  }
}

/** The amounts an order event carries, from the order's snapshot. */
export function orderAmounts(order: {
  unitPriceMinor: bigint;
  quantity: number;
  shippingMinor: bigint;
  totalMinor: bigint;
  saleFeeMinor: bigint;
  currency: string;
}): Pick<OrderPaidPayload, 'total' | 'subtotal' | 'shipping' | 'saleFee'> {
  const money = (amount: bigint) => ({ amount: amount.toString(), currency: order.currency });
  return {
    total: money(order.totalMinor),
    subtotal: money(order.unitPriceMinor * BigInt(order.quantity)),
    shipping: money(order.shippingMinor),
    saleFee: money(order.saleFeeMinor),
  };
}
