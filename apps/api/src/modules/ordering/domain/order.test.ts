import { Money } from '@mr/money';
import { canPay, priceOrder, statusAfterPayment } from './order.js';

describe('priceOrder', () => {
  it('adds the flat shipping fee below the free-shipping threshold', () => {
    const pricing = priceOrder(Money.fromMajor('19900', 'COP'), 2);
    expect(pricing.subtotal.toMajorString()).toBe('39800.00');
    expect(pricing.shipping.toMajorString()).toBe('9900.00');
    expect(pricing.total.toMajorString()).toBe('49700.00');
  });

  it('ships for free from the threshold on', () => {
    const pricing = priceOrder(Money.fromMajor('39950', 'COP'), 2);
    expect(pricing.shipping.isZero()).toBe(true);
    expect(pricing.total.toMajorString()).toBe('79900.00');
  });

  it('uses the rates of the price currency', () => {
    expect(priceOrder(Money.fromMajor('100', 'ARS'), 1).shipping.toMajorString()).toBe('2500.00');
  });

  it('refuses currencies without shipping rates', () => {
    expect(() => priceOrder(Money.fromMajor('10', 'USD'), 1)).toThrow(RangeError);
  });

  it('rejects non-positive quantities', () => {
    expect(() => priceOrder(Money.fromMajor('10', 'COP'), 0)).toThrow(RangeError);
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
