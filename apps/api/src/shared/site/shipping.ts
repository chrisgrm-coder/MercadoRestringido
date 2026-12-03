import { type CurrencyCode, Money } from '@mr/money';

/**
 * Simulated flat shipping, free from a threshold (major units, per currency). Shared by the
 * catalog ("Envío gratis" badges, search facet) and ordering (checkout quote) until the
 * shipping module brings real carrier quotes.
 */
export const SHIPPING_RATES: Partial<Record<CurrencyCode, { flat: string; freeFrom: string }>> = {
  COP: { flat: '9900', freeFrom: '79900' },
  ARS: { flat: '2500', freeFrom: '60000' },
};

function ratesFor(currency: CurrencyCode): { flat: string; freeFrom: string } {
  const rates = SHIPPING_RATES[currency];
  if (!rates) throw new RangeError(`No shipping rates for ${currency}`);
  return rates;
}

/** Shipping for an order subtotal: the flat fee, or zero from the free-shipping threshold. */
export function shippingFor(subtotal: Money): Money {
  const rates = ratesFor(subtotal.currency);
  return subtotal.lessThan(Money.fromMajor(rates.freeFrom, subtotal.currency))
    ? Money.fromMajor(rates.flat, subtotal.currency)
    : Money.zero(subtotal.currency);
}

/** Whether a single unit at this price already ships for free. */
export function isFreeShipping(unitPrice: Money): boolean {
  return shippingFor(unitPrice).isZero();
}
