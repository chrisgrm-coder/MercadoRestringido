import { HttpStatus, Injectable } from '@nestjs/common';
import type { Money } from '@mr/money';
import type { Tx } from '../../../shared/events/domain-event.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { type CombinationPart, variationLabel } from '../domain/variation.js';
import { appendListingChanged } from './listing-events.js';
import { FeeSchedule } from './fee-schedule.js';
import { type ListingPricing, listingPricing, toMoney } from './listing-pricing.js';

export { LISTING_CHANGED, type ListingChangedPayload } from './listing-events.js';

/** What search needs to index a listing. */
export interface ListingSearchFacts extends ListingPricing {
  id: string;
  sellerId: string;
  title: string;
  /** classic | premium: Premium ranks first in relevance order. */
  listingType: string;
  /** Only active listings can be found. */
  status: string;
  /** Leaf first, then its root. */
  categoryIds: string[];
  categoryNames: string[];
  condition: string;
  availableQuantity: number;
  soldQuantity: number;
  listedAt: Date;
  pictureUrl: string | null;
  /** Attribute values, plus the values of variations that are in stock. */
  attributes: { id: string; value: string }[];
}

/** A category with the attributes search may offer as filters. */
export interface SearchableCategory {
  id: string;
  name: string;
  parentId: string | null;
  filterableAttributes: { id: string; name: string }[];
}

export interface PurchasableVariation {
  id: string;
  /** "Color: Negro · Talla: 40", kept on the order. */
  label: string;
  availableQuantity: number;
  pictureUrl: string | null;
}

export interface PurchasableListing {
  id: string;
  sellerId: string;
  title: string;
  price: Money;
  /** Premium listings offer interest-free installments. */
  listingType: 'classic' | 'premium';
  /** The marketplace's fee per unit sold at `price` (fee rules of its category and type). */
  unitSaleFee: Money;
  /** The variation's stock when one was chosen, else the listing's. */
  availableQuantity: number;
  /** The variation's picture when it has one. */
  pictureUrl: string | null;
  variation: PurchasableVariation | null;
}

/** A listing (and variation) a cart refers to. */
export interface CartLineRef {
  listingId: string;
  variationId: string | null;
}

/**
 * What a cart shows about one of its items. `sellable` is false when the listing is paused,
 * closed or gone, or the variation no longer exists; the facts are then best effort.
 */
export interface CartLineFacts {
  sellable: boolean;
  sellerId: string;
  title: string;
  price: Money;
  availableQuantity: number;
  pictureUrl: string | null;
  variationLabel: string | null;
}

/**
 * What other modules (ordering) may ask the catalog: listing facts needed to buy, and
 * stock reservation. Stock changes run inside the caller's transaction so the order and
 * the stock movement commit (or roll back) together.
 *
 * A listing with variations is bought one variation at a time. Its own stock is the sum of
 * its variations', so every movement updates both in the same transaction.
 */
@Injectable()
export class CatalogReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly fees: FeeSchedule,
  ) {}

  /** Who sells a listing and whether it is active, or 404 `listing_not_found`. */
  async owner(
    listingId: string,
  ): Promise<{ id: string; sellerId: string; title: string; active: boolean }> {
    const row = await this.prisma.client.listing.findUnique({
      where: { id: listingId },
      select: { id: true, sellerId: true, title: true, status: true },
    });
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'listing_not_found', 'Listing not found.');
    }
    return {
      id: row.id,
      sellerId: row.sellerId,
      title: row.title,
      active: row.status === 'active',
    };
  }

  /**
   * An active listing (and the chosen variation), or 404 `listing_not_found` /
   * `variation_not_found`, 409 `listing_unavailable`, 422 `variation_required`.
   */
  async purchasable(
    listingId: string,
    tx?: Tx,
    variationId?: string | null,
  ): Promise<PurchasableListing> {
    const db = tx ?? this.prisma.client;
    const row = await db.listing.findUnique({
      where: { id: listingId },
      include: {
        pictures: { orderBy: { position: 'asc' }, take: 1 },
        category: { select: { parentId: true } },
        _count: { select: { variations: true } },
      },
    });
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'listing_not_found', 'Listing not found.');
    }
    if (row.status !== 'active') {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'listing_unavailable',
        'This listing is not available for sale.',
      );
    }
    const price = toMoney(row.priceMinor, row.currency);
    const listingType = row.listingType === 'premium' ? 'premium' : 'classic';
    const { fee } = await this.fees.feeFor(
      listingType,
      [row.categoryId, ...(row.category.parentId ? [row.category.parentId] : [])],
      price,
    );
    const listing: PurchasableListing = {
      id: row.id,
      sellerId: row.sellerId,
      title: row.title,
      price,
      listingType,
      unitSaleFee: fee,
      availableQuantity: row.availableQuantity,
      pictureUrl: row.pictures[0]?.url ?? null,
      variation: null,
    };
    if (!variationId) {
      if (row._count.variations > 0) {
        throw new DomainProblem(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'variation_required',
          'Choose a variation of this listing.',
        );
      }
      return listing;
    }
    const variation = await db.listingVariation.findFirst({
      where: { id: variationId, listingId },
    });
    if (!variation) {
      throw new DomainProblem(
        HttpStatus.NOT_FOUND,
        'variation_not_found',
        'This listing has no such variation.',
      );
    }
    const combination = variation.combination as unknown as CombinationPart[];
    const names = await db.attribute.findMany({
      where: { id: { in: combination.map((part) => part.attributeId) } },
    });
    const label = variationLabel(combination, new Map(names.map((a) => [a.id, a.name])));
    return {
      ...listing,
      availableQuantity: variation.availableQuantity,
      pictureUrl: variation.pictureUrl ?? listing.pictureUrl,
      variation: {
        id: variation.id,
        label,
        availableQuantity: variation.availableQuantity,
        pictureUrl: variation.pictureUrl,
      },
    };
  }

  /**
   * Facts for every line of a cart, in a few queries and without throwing: a line whose
   * listing is gone is left out of the map. Keyed by {@link cartLineKey}.
   */
  async cartLines(refs: readonly CartLineRef[]): Promise<Map<string, CartLineFacts>> {
    const result = new Map<string, CartLineFacts>();
    if (refs.length === 0) return result;
    const db = this.prisma.client;
    const listingIds = [...new Set(refs.map((ref) => ref.listingId))];
    const variationIds = [
      ...new Set(refs.flatMap((ref) => (ref.variationId ? [ref.variationId] : []))),
    ];
    const [listings, variations] = await Promise.all([
      db.listing.findMany({
        where: { id: { in: listingIds } },
        include: {
          pictures: { orderBy: { position: 'asc' }, take: 1 },
          _count: { select: { variations: true } },
        },
      }),
      variationIds.length
        ? db.listingVariation.findMany({ where: { id: { in: variationIds } } })
        : Promise.resolve([]),
    ]);
    const attributeIds = new Set<string>();
    for (const variation of variations) {
      for (const part of variation.combination as unknown as CombinationPart[]) {
        attributeIds.add(part.attributeId);
      }
    }
    const names = attributeIds.size
      ? await db.attribute.findMany({ where: { id: { in: [...attributeIds] } } })
      : [];
    const attributeNames = new Map(names.map((a) => [a.id, a.name]));
    const listingById = new Map(listings.map((row) => [row.id, row]));
    const variationById = new Map(variations.map((row) => [row.id, row]));

    for (const ref of refs) {
      const listing = listingById.get(ref.listingId);
      if (!listing) continue;
      const base: CartLineFacts = {
        sellable: listing.status === 'active',
        sellerId: listing.sellerId,
        title: listing.title,
        price: toMoney(listing.priceMinor, listing.currency),
        availableQuantity: listing.availableQuantity,
        pictureUrl: listing.pictures[0]?.url ?? null,
        variationLabel: null,
      };
      if (!ref.variationId) {
        // A listing that gained variations after it was added can no longer be bought as is.
        if (listing._count.variations > 0) base.sellable = false;
        result.set(cartLineKey(ref), base);
        continue;
      }
      const variation = variationById.get(ref.variationId);
      if (!variation || variation.listingId !== listing.id) {
        result.set(cartLineKey(ref), { ...base, sellable: false, availableQuantity: 0 });
        continue;
      }
      result.set(cartLineKey(ref), {
        ...base,
        availableQuantity: variation.availableQuantity,
        pictureUrl: variation.pictureUrl ?? base.pictureUrl,
        variationLabel: variationLabel(
          variation.combination as unknown as CombinationPart[],
          attributeNames,
        ),
      });
    }
    return result;
  }

  /**
   * Atomically takes `quantity` units (of the variation, if given): conditional UPDATEs, so
   * two buyers can never both get the last unit. Throws 409 `out_of_stock` when not enough
   * is left.
   */
  async reserveStock(
    tx: Tx,
    listingId: string,
    quantity: number,
    variationId?: string | null,
  ): Promise<void> {
    if (variationId) {
      const takenVariation = await tx.$executeRaw`
        UPDATE catalog.listing_variations
           SET available_quantity = available_quantity - ${quantity}
         WHERE id = ${variationId}::uuid
           AND listing_id = ${listingId}::uuid
           AND available_quantity >= ${quantity}`;
      if (takenVariation === 0) throw outOfStock();
    }
    const taken = await tx.$executeRaw`
      UPDATE catalog.listings
         SET available_quantity = available_quantity - ${quantity},
             updated_at = now()
       WHERE id = ${listingId}::uuid
         AND status = 'active'
         AND available_quantity >= ${quantity}`;
    if (taken === 0) throw outOfStock();
    await this.changed(tx, listingId);
  }

  /** Gives reserved units back (e.g. the payment was rejected). */
  async releaseStock(
    tx: Tx,
    listingId: string,
    quantity: number,
    variationId?: string | null,
  ): Promise<void> {
    if (variationId) {
      await tx.listingVariation.update({
        where: { id: variationId },
        data: { availableQuantity: { increment: quantity } },
      });
    }
    await tx.listing.update({
      where: { id: listingId },
      data: { availableQuantity: { increment: quantity } },
    });
    await this.changed(tx, listingId);
  }

  /** Counts a completed sale (used for "relevance" ordering). */
  async recordSale(
    tx: Tx,
    listingId: string,
    quantity: number,
    variationId?: string | null,
  ): Promise<void> {
    if (variationId) {
      await tx.listingVariation.update({
        where: { id: variationId },
        data: { soldQuantity: { increment: quantity } },
      });
    }
    await tx.listing.update({
      where: { id: listingId },
      data: { soldQuantity: { increment: quantity } },
    });
    await this.changed(tx, listingId);
  }

  /** Takes back a counted sale (the seller cancelled it and refunded the buyer). */
  async unrecordSale(
    tx: Tx,
    listingId: string,
    quantity: number,
    variationId?: string | null,
  ): Promise<void> {
    if (variationId) {
      await tx.$executeRaw`
        UPDATE catalog.listing_variations
           SET sold_quantity = GREATEST(sold_quantity - ${quantity}, 0)
         WHERE id = ${variationId}::uuid`;
    }
    await tx.$executeRaw`
      UPDATE catalog.listings
         SET sold_quantity = GREATEST(sold_quantity - ${quantity}, 0), updated_at = now()
       WHERE id = ${listingId}::uuid`;
    await this.changed(tx, listingId);
  }

  /** Search facts for some listings, or for every listing when `listingIds` is omitted. */
  async searchFacts(listingIds?: string[]): Promise<ListingSearchFacts[]> {
    const rows = await this.prisma.client.listing.findMany({
      where: listingIds ? { id: { in: listingIds } } : {},
      orderBy: { id: 'asc' },
      include: {
        category: { include: { parent: true } },
        pictures: { orderBy: { position: 'asc' }, take: 1 },
        attributes: true,
        variations: { where: { availableQuantity: { gt: 0 } } },
      },
    });
    return rows.map((row) => {
      const categories = [row.category, ...(row.category.parent ? [row.category.parent] : [])];
      const values = new Map<string, { id: string; value: string }>();
      const add = (id: string, value: string) => values.set(`${id}:${value}`, { id, value });
      for (const attribute of row.attributes) add(attribute.attributeId, attribute.value);
      for (const variation of row.variations) {
        for (const part of variation.combination as { attributeId: string; value: string }[]) {
          add(part.attributeId, part.value);
        }
      }
      return {
        ...listingPricing(row),
        id: row.id,
        sellerId: row.sellerId,
        title: row.title,
        status: row.status,
        listingType: row.listingType,
        categoryIds: categories.map((c) => c.id),
        categoryNames: categories.map((c) => c.name),
        condition: row.condition,
        availableQuantity: row.availableQuantity,
        soldQuantity: row.soldQuantity,
        listedAt: row.createdAt,
        pictureUrl: row.pictures[0]?.url ?? null,
        attributes: [...values.values()],
      };
    });
  }

  /** Every category with its filterable attributes, in display order. */
  async searchableCategories(): Promise<SearchableCategory[]> {
    const rows = await this.prisma.client.category.findMany({
      orderBy: { position: 'asc' },
      include: {
        attributes: {
          where: { filterable: true },
          orderBy: { position: 'asc' },
          include: { attribute: true },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      parentId: row.parentId,
      filterableAttributes: row.attributes.map((link) => ({
        id: link.attributeId,
        name: link.attribute.name,
      })),
    }));
  }

  /** Display names of every attribute, by id. */
  async attributeNames(): Promise<Map<string, string>> {
    const rows = await this.prisma.client.attribute.findMany();
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  private async changed(tx: Tx, listingId: string): Promise<void> {
    await appendListingChanged(this.outbox, tx, listingId);
  }
}

/** Map key of a cart line in {@link CatalogReader.cartLines}. */
export function cartLineKey(ref: CartLineRef): string {
  return `${ref.listingId}:${ref.variationId ?? ''}`;
}

function outOfStock(): DomainProblem {
  return new DomainProblem(
    HttpStatus.CONFLICT,
    'out_of_stock',
    'There is not enough stock for that quantity.',
  );
}
