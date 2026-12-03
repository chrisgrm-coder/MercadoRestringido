import { Money } from '@mr/money';

export type OrderStatus = 'pending_payment' | 'payment_rejected' | 'paid' | 'cancelled';

/** v0.1 shipping: a flat simulated fee, free above a threshold (both in major units). */
export const SHIPPING_FLAT_FEE_MAJOR = '2500';
export const FREE_SHIPPING_FROM_MAJOR = '60000';

export interface OrderPricing {
  subtotal: Money;
  shipping: Money;
  total: Money;
}

export function priceOrder(unitPrice: Money, quantity: number): OrderPricing {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError(`Quantity must be a positive integer, got ${quantity}`);
  }
  const subtotal = unitPrice.multiply(quantity);
  const freeFrom = Money.fromMajor(FREE_SHIPPING_FROM_MAJOR, unitPrice.currency);
  const shipping = subtotal.lessThan(freeFrom)
    ? Money.fromMajor(SHIPPING_FLAT_FEE_MAJOR, unitPrice.currency)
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
