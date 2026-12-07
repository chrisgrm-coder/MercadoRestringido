import { Money, isCurrencyCode } from '@mr/money';
import { isFreeShipping } from '../../../shared/site/shipping.js';
import { discountPercent } from '../domain/pricing.js';

export function toMoney(minor: bigint, currency: string): Money {
  if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
  return Money.of(minor, currency);
}

export interface ListingPricing {
  price: Money;
  /** Struck-through price; null when there is no real discount. */
  originalPrice: Money | null;
  discountPercent: number | null;
  freeShipping: boolean;
}

/** Price facts every listing view shows: price, discount and the free-shipping badge. */
export function listingPricing(row: {
  priceMinor: bigint;
  originalPriceMinor: bigint | null;
  currency: string;
}): ListingPricing {
  const price = toMoney(row.priceMinor, row.currency);
  const original =
    row.originalPriceMinor === null ? null : toMoney(row.originalPriceMinor, row.currency);
  const percent = discountPercent(price, original);
  return {
    price,
    originalPrice: percent === null ? null : original,
    discountPercent: percent,
    freeShipping: isFreeShipping(price),
  };
}
