import { HttpStatus, Injectable } from '@nestjs/common';
import type { Money } from '@mr/money';
import type { Tx } from '../../../shared/events/domain-event.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { toMoney } from './catalog-query.service.js';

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
  constructor(private readonly prisma: PrismaService) {}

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
  }

  /** Gives reserved units back (e.g. the payment was rejected). */
  async releaseStock(tx: Tx, listingId: string, quantity: number): Promise<void> {
    await tx.listing.update({
      where: { id: listingId },
      data: { availableQuantity: { increment: quantity } },
    });
  }

  /** Counts a completed sale (used for "relevance" ordering). */
  async recordSale(tx: Tx, listingId: string, quantity: number): Promise<void> {
    await tx.listing.update({
      where: { id: listingId },
      data: { soldQuantity: { increment: quantity } },
    });
  }
}
