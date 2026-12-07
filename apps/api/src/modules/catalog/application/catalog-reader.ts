import { HttpStatus, Injectable } from '@nestjs/common';
import type { Money } from '@mr/money';
import type { Tx } from '../../../shared/events/domain-event.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { type CombinationPart, variationLabel } from '../domain/variation.js';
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
  /** The variation's stock when one was chosen, else the listing's. */
  availableQuantity: number;
  /** The variation's picture when it has one. */
  pictureUrl: string | null;
  variation: PurchasableVariation | null;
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
    const listing: PurchasableListing = {
      id: row.id,
      sellerId: row.sellerId,
      title: row.title,
      price: toMoney(row.priceMinor, row.currency),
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

function outOfStock(): DomainProblem {
  return new DomainProblem(
    HttpStatus.CONFLICT,
    'out_of_stock',
    'There is not enough stock for that quantity.',
  );
}
