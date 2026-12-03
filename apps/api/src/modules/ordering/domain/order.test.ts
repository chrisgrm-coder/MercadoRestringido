import { Money } from '@mr/money';
import { canPay, priceOrder, statusAfterPayment } from './order.js';

describe('priceOrder', () => {
  it('adds the flat shipping fee below the free-shipping threshold', () => {
    const pricing = priceOrder(Money.fromMajor('19999.99', 'ARS'), 2);
    expect(pricing.subtotal.toMajorString()).toBe('39999.98');
    expect(pricing.shipping.toMajorString()).toBe('2500.00');
    expect(pricing.total.toMajorString()).toBe('42499.98');
  });

  it('ships for free from the threshold on', () => {
    const pricing = priceOrder(Money.fromMajor('30000', 'ARS'), 2);
    expect(pricing.shipping.isZero()).toBe(true);
    expect(pricing.total.toMajorString()).toBe('60000.00');
  });

  it('rejects non-positive quantities', () => {
    expect(() => priceOrder(Money.fromMajor('10', 'ARS'), 0)).toThrow(RangeError);
  });
});

describe('order status', () => {
  it('allows paying only while waiting for a successful payment', () => {
    expect(canPay('pending_payment')).toBe(true);
    expect(canPay('payment_rejected')).toBe(true);
    expect(canPay('paid')).toBe(false);
    expect(canPay('cancelled')).toBe(false);
  });

  it('maps payment outcomes to order statuses', () => {
    expect(statusAfterPayment('approved')).toBe('paid');
    expect(statusAfterPayment('pending')).toBe('pending_payment');
    expect(statusAfterPayment('rejected')).toBe('payment_rejected');
  });
});
