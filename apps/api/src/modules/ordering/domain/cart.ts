import type { Money } from '@mr/money';
import type { ShippingZone } from '../../../shared/site/colombia.js';
import { missingForFreeShipping, shippingFor } from '../../../shared/site/shipping.js';

export type CartLineStatus = 'available' | 'insufficient_stock' | 'unavailable';

/** A cart item together with what the catalog says about it now. */
export interface CartLine {
  id: string;
  sellerId: string;
  quantity: number;
  /** Units the catalog has left (of the variation, if any). */
  availableQuantity: number;
  /** False when paused, closed, deleted or the variation is gone. */
  sellable: boolean;
  unitPrice: Money;
  /** Price snapshot taken when the item was added or its quantity last changed. */
  snapshotPrice: Money;
  addedAt: Date;
}

export interface PricedCartLine<L extends CartLine> {
  line: L;
  status: CartLineStatus;
  /** Units that count towards the totals: none if unavailable, at most what is left. */
  billableQuantity: number;
  subtotal: Money;
  priceChanged: boolean;
}

export interface CartPackage<L extends CartLine> {
  sellerId: string;
  zone: ShippingZone;
  lines: PricedCartLine<L>[];
  subtotal: Money;
  shipping: Money;
  total: Money;
  /** What this seller's items lack for free shipping; null once free or with nothing to ship. */
  missingForFreeShipping: Money | null;
}

export interface PricedCart<L extends CartLine> {
  packages: CartPackage<L>[];
  itemCount: number;
  /** Null when nothing in the cart can be bought. */
  totals: { subtotal: Money; shipping: Money; total: Money } | null;
}

export function lineStatus(line: Pick<CartLine, 'sellable' | 'availableQuantity' | 'quantity'>) {
  if (!line.sellable || line.availableQuantity <= 0) return 'unavailable';
  return line.quantity > line.availableQuantity ? 'insufficient_stock' : 'available';
}

/**
 * Groups a cart into one package per seller (they ship together), newest first, and prices
 * it. Shipping is quoted per package by its seller's zone, so items of one seller add up towards free shipping.
 * Unavailable lines stay in their package for the shopper to see but count for nothing; a
 * package of only unavailable lines costs nothing to ship.
 */
export function priceCart<L extends CartLine>(
  lines: readonly L[],
  zoneOf: (sellerId: string) => ShippingZone,
): PricedCart<L> {
  const newestFirst = [...lines].sort((a, b) => b.addedAt.getTime() - a.addedAt.getTime());
  const bySeller = new Map<string, L[]>();
  for (const line of newestFirst) {
    const group = bySeller.get(line.sellerId) ?? [];
    group.push(line);
    bySeller.set(line.sellerId, group);
  }

  const packages: CartPackage<L>[] = [];
  let itemCount = 0;
  let totals: PricedCart<L>['totals'] = null;
  for (const [sellerId, group] of bySeller) {
    const priced = group.map((line): PricedCartLine<L> => {
      const status = lineStatus(line);
      const billableQuantity =
        status === 'unavailable' ? 0 : Math.min(line.quantity, line.availableQuantity);
      return {
        line,
        status,
        billableQuantity,
        subtotal: line.unitPrice.multiply(billableQuantity),
        priceChanged: !line.unitPrice.equals(line.snapshotPrice),
      };
    });
    const billable = priced.filter((p) => p.billableQuantity > 0);
    const subtotal = billable.reduce(
      (sum, p) => sum.add(p.subtotal),
      group[0]!.unitPrice.multiply(0),
    );
    const zone = zoneOf(sellerId);
    const shipping = billable.length ? shippingFor(subtotal, zone) : subtotal;
    const total = subtotal.add(shipping);
    packages.push({
      sellerId,
      zone,
      lines: priced,
      subtotal,
      shipping,
      total,
      missingForFreeShipping: billable.length ? missingForFreeShipping(subtotal) : null,
    });

    if (billable.length === 0) continue;
    itemCount += billable.reduce((sum, p) => sum + p.billableQuantity, 0);
    totals = totals
      ? {
          subtotal: totals.subtotal.add(subtotal),
          shipping: totals.shipping.add(shipping),
          total: totals.total.add(total),
        }
      : { subtotal, shipping, total };
  }
  return { packages, itemCount, totals };
}
