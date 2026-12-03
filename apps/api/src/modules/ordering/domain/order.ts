import { type CurrencyCode, Money } from '@mr/money';

export type OrderStatus = 'pending_payment' | 'payment_rejected' | 'paid' | 'cancelled';

/**
 * v0.1 shipping: a flat simulated fee, free from a threshold (major units, per currency).
 * Values are made up for the simulation; real carrier quotes arrive with the shipping module.
 */
export const SHIPPING_RATES: Partial<Record<CurrencyCode, { flat: string; freeFrom: string }>> = {
  COP: { flat: '9900', freeFrom: '79900' },
  ARS: { flat: '2500', freeFrom: '60000' },
};

export interface OrderPricing {
  subtotal: Money;
  shipping: Money;
  total: Money;
}

export function priceOrder(unitPrice: Money, quantity: number): OrderPricing {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError(`Quantity must be a positive integer, got ${quantity}`);
  }
  const rates = SHIPPING_RATES[unitPrice.currency];
  if (!rates) throw new RangeError(`No shipping rates for ${unitPrice.currency}`);
  const subtotal = unitPrice.multiply(quantity);
  const shipping = subtotal.lessThan(Money.fromMajor(rates.freeFrom, unitPrice.currency))
    ? Money.fromMajor(rates.flat, unitPrice.currency)
    : Money.zero(unitPrice.currency);
  return { subtotal, shipping, total: subtotal.add(shipping) };
}

/** A buyer may (re)try paying only while the order waits for a successful payment. */
export function canPay(status: OrderStatus): boolean {
  return status === 'pending_payment' || status === 'payment_rejected';
}

/** Order status after a payment attempt finishes. */
export function statusAfterPayment(
  payment: 'approved' | 'pending' | 'rejected',
): Extract<OrderStatus, 'paid' | 'pending_payment' | 'payment_rejected'> {
  switch (payment) {
    case 'approved':
      return 'paid';
    case 'pending':
      return 'pending_payment';
    case 'rejected':
      return 'payment_rejected';
  }
}
