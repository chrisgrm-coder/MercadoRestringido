import { type CurrencyCode, Money } from '@mr/money';
import { endOfBusinessDay, type ShippingZone } from './colombia.js';

/**
 * Simulated shipping rates (major units, per currency and zone), free from a threshold.
 * Shared by the catalog ("Envío gratis" badges, search facet), ordering (cart and checkout
 * prices) and shipping.
 */
export const SHIPPING_RATES: Partial<
  Record<CurrencyCode, { byZone: Record<ShippingZone, string>; freeFrom: string }>
> = {
  COP: {
    byZone: { local: '9900', regional: '12900', national: '16900', remote: '29900' },
    freeFrom: '79900',
  },
};

/** Business days a seller has to hand a paid package over to the carrier. */
export const HANDLING_BUSINESS_DAYS = 2;

/** Business days past that deadline after which a sale nobody dispatched is cancelled. */
export const DISPATCH_GRACE_BUSINESS_DAYS = 3;

/** Business days a package travels. */
export const TRANSIT_BUSINESS_DAYS: Record<ShippingZone, number> = {
  local: 1,
  regional: 2,
  national: 4,
  remote: 8,
};

function ratesFor(currency: CurrencyCode) {
  const rates = SHIPPING_RATES[currency];
  if (!rates) throw new RangeError(`No shipping rates for ${currency}`);
  return rates;
}

/** The subtotal from which shipping is free. */
export function freeShippingFrom(currency: CurrencyCode): Money {
  return Money.fromMajor(ratesFor(currency).freeFrom, currency);
}

/** Shipping for a package: the zone's rate, or zero from the free-shipping threshold. */
export function shippingFor(subtotal: Money, zone: ShippingZone): Money {
  return missingForFreeShipping(subtotal)
    ? Money.fromMajor(ratesFor(subtotal.currency).byZone[zone], subtotal.currency)
    : Money.zero(subtotal.currency);
}

/** Free shipping is free for the buyer only: from the threshold, the seller pays the rate. */
export function sellerShippingFor(subtotal: Money, zone: ShippingZone): Money {
  return isFreeShipping(subtotal)
    ? Money.fromMajor(ratesFor(subtotal.currency).byZone[zone], subtotal.currency)
    : Money.zero(subtotal.currency);
}

/** The cheapest and the dearest zone: what free shipping may cost a seller. */
export function shippingRateRange(currency: CurrencyCode): { min: Money; max: Money } {
  const { byZone } = ratesFor(currency);
  return {
    min: Money.fromMajor(byZone.local, currency),
    max: Money.fromMajor(byZone.remote, currency),
  };
}

/** From when a package that was never handed over gets its sales cancelled. */
export function dispatchGivenUpAt(handlingDeadline: Date): Date {
  return endOfBusinessDay(handlingDeadline, DISPATCH_GRACE_BUSINESS_DAYS);
}

/** What is left to add to a subtotal for free shipping; null once it ships for free. */
export function missingForFreeShipping(subtotal: Money): Money | null {
  const threshold = freeShippingFrom(subtotal.currency);
  return subtotal.lessThan(threshold) ? threshold.subtract(subtotal) : null;
}

/** Whether a single unit at this price already ships for free. */
export function isFreeShipping(unitPrice: Money): boolean {
  return missingForFreeShipping(unitPrice) === null;
}

/** The end of the day a package paid at `paidAt` should arrive. */
export function deliveryEstimate(paidAt: Date, zone: ShippingZone): Date {
  return endOfBusinessDay(paidAt, HANDLING_BUSINESS_DAYS + TRANSIT_BUSINESS_DAYS[zone]);
}
