import type { Money } from '@mr/money';
import { shippingFor } from '../../../shared/site/shipping.js';

export type OrderStatus = 'pending_payment' | 'payment_rejected' | 'paid' | 'cancelled';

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
  const shipping = shippingFor(subtotal);
  return { subtotal, shipping, total: subtotal.add(shipping) };
}

/** Purchase (and order) status after a payment attempt finishes. */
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
