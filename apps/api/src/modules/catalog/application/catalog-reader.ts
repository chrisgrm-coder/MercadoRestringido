import { HttpStatus, Injectable } from '@nestjs/common';
import type { Money } from '@mr/money';
import type { Tx } from '../../../shared/events/domain-event.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { type ListingPricing, listingPricing, toMoney } from './listing-pricing.js';

/** Something a shopper sees in a listing changed (stock, sales, content, status). */
export const LISTING_CHANGED = 'catalog.listing_changed';
export interface ListingChangedPayload {
  listingId: string;
}

/** What search needs to index a listing. */
export interface ListingSearchFacts extends ListingPricing {
  id: string;
  title: string;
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

export interface PurchasableListing {
  id: string;
  sellerId: string;
  title: string;
  price: Money;
  availableQuantity: number;
  pictureUrl: string | null;
}

/**
 * What other modules (ordering) may ask the catalog: listing facts needed to buy, and
 * stock reservation. Stock changes run inside the caller's transaction so the order and
 * the stock movement commit (or roll back) together.
 */
@Injectable()
export class CatalogReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  /** An active listing, or 404 `listing_not_found` / 409 `listing_unavailable`. */
  async purchasable(listingId: string, tx?: Tx): Promise<PurchasableListing> {
    const db = tx ?? this.prisma.client;
    const row = await db.listing.findUnique({
      where: { id: listingId },
      include: { pictures: { orderBy: { position: 'asc' }, take: 1 } },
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
    return {
      id: row.id,
      sellerId: row.sellerId,
      title: row.title,
      price: toMoney(row.priceMinor, row.currency),
      availableQuantity: row.availableQuantity,
      pictureUrl: row.pictures[0]?.url ?? null,
    };
  }

  /**
   * Atomically takes `quantity` units: a single conditional UPDATE, so two buyers can
   * never both get the last unit. Throws 409 `out_of_stock` when not enough is left.
   */
  async reserveStock(tx: Tx, listingId: string, quantity: number): Promise<void> {
    const taken = await tx.$executeRaw`
      UPDATE catalog.listings
         SET available_quantity = available_quantity - ${quantity},
             updated_at = now()
       WHERE id = ${listingId}::uuid
         AND status = 'active'
         AND available_quantity >= ${quantity}`;
    if (taken === 0) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'out_of_stock',
        'There is not enough stock for that quantity.',
      );
    }
    await this.changed(tx, listingId);
  }

  /** Gives reserved units back (e.g. the payment was rejected). */
  async releaseStock(tx: Tx, listingId: string, quantity: number): Promise<void> {
    await tx.listing.update({
      where: { id: listingId },
      data: { availableQuantity: { increment: quantity } },
    });
    await this.changed(tx, listingId);
  }

  /** Counts a completed sale (used for "relevance" ordering). */
  async recordSale(tx: Tx, listingId: string, quantity: number): Promise<void> {
    await tx.listing.update({
      where: { id: listingId },
      data: { soldQuantity: { increment: quantity } },
    });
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
        title: row.title,
        status: row.status,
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
    await this.outbox.append<ListingChangedPayload>(tx, {
      type: LISTING_CHANGED,
      aggregate: `listing:${listingId}`,
      payload: { listingId },
    });
  }
}
