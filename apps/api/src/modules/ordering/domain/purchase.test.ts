import { Money } from '@mr/money';
import {
  canPayPurchase,
  CHARGE_LOCK_MS,
  chargeInFlight,
  installmentOptions,
  orderStatusFor,
  planPurchase,
  splitByWeight,
} from './purchase.js';

const cop = (major: string) => Money.fromMajor(major, 'COP');

describe('planPurchase', () => {
  it('makes one pack per seller in the order they first appear, shipping per pack', () => {
    const plan = planPurchase([
      { sellerId: 'b', unitPrice: cop('20000'), quantity: 1 },
      { sellerId: 'a', unitPrice: cop('50000'), quantity: 1 },
      { sellerId: 'b', unitPrice: cop('15000'), quantity: 2 },
    ]);
    expect(plan.packs.map((p) => p.sellerId)).toEqual(['b', 'a']);
    const [b, a] = plan.packs;
    expect(b!.subtotal.toMajorString()).toBe('50000.00');
    expect(b!.shipping.toMajorString()).toBe('9900.00');
    expect(a!.shipping.toMajorString()).toBe('9900.00');
    expect(plan.subtotal.toMajorString()).toBe('100000.00');
    expect(plan.shipping.toMajorString()).toBe('19800.00');
    expect(plan.total.toMajorString()).toBe('119800.00');
  });

  it('splits a pack shipping across its orders by subtotal, in whole pesos, adding up exactly', () => {
    const plan = planPurchase([
      { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
      { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
      { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
    ]);
    const shares = plan.packs[0]!.orders.map((o) => o.shipping.toMajorString());
    expect(shares).toEqual(['3300.00', '3300.00', '3300.00']);

    const uneven = planPurchase([
      { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
      { sellerId: 'a', unitPrice: cop('20000'), quantity: 1 },
    ]).packs[0]!;
    const parts = uneven.orders.map((o) => o.shipping);
    expect(parts.map((p) => p.toMajorString())).toEqual(['3300.00', '6600.00']);
    for (const order of uneven.orders) {
      expect(order.total.equals(order.subtotal.add(order.shipping))).toBe(true);
    }
  });

  it('gives free shipping to a pack from the threshold, so its orders ship free too', () => {
    const plan = planPurchase([
      { sellerId: 'a', unitPrice: cop('40000'), quantity: 1 },
      { sellerId: 'a', unitPrice: cop('39900'), quantity: 1 },
    ]);
    expect(plan.packs[0]!.shipping.isZero()).toBe(true);
    expect(plan.packs[0]!.orders.every((o) => o.shipping.isZero())).toBe(true);
  });

  it('refuses empty purchases and bad quantities', () => {
    expect(() => planPurchase([])).toThrow(RangeError);
    expect(() => planPurchase([{ sellerId: 'a', unitPrice: cop('1'), quantity: 0 }])).toThrow(
      RangeError,
    );
  });
});

describe('splitByWeight', () => {
  it('keeps whole pesos and hands the remainder to the first parts', () => {
    const parts = splitByWeight(cop('9900'), [
      cop('1'),
      cop('1'),
      cop('1'),
      cop('1'),
      cop('1'),
      cop('1'),
      cop('1'),
    ]);
    expect(parts.every((p) => p.amount % 100n === 0n)).toBe(true);
    expect(parts.reduce((a, b) => a.add(b)).toMajorString()).toBe('9900.00');
    expect(parts[0]!.toMajorString()).toBe('1415.00');
    expect(parts[6]!.toMajorString()).toBe('1414.00');
  });

  it('splits evenly when every weight is zero and returns zeros for zero', () => {
    expect(splitByWeight(cop('100'), [cop('0'), cop('0')]).map((p) => p.toMajorString())).toEqual([
      '50.00',
      '50.00',
    ]);
    expect(splitByWeight(cop('0'), [cop('5')])[0]!.isZero()).toBe(true);
  });
});

describe('purchase rules', () => {
  it('can be paid while pending or after a rejection only', () => {
    expect(canPayPurchase('pending_payment')).toBe(true);
    expect(canPayPurchase('payment_rejected')).toBe(true);
    expect(canPayPurchase('paid')).toBe(false);
    expect(canPayPurchase('expired')).toBe(false);
  });

  it('treats a charge as in flight for a limited time only', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    expect(chargeInFlight(null, start)).toBe(false);
    expect(chargeInFlight(start, new Date(start.getTime() + CHARGE_LOCK_MS - 1))).toBe(true);
    expect(chargeInFlight(start, new Date(start.getTime() + CHARGE_LOCK_MS))).toBe(false);
  });

  it('cancels the orders of an expired purchase', () => {
    expect(orderStatusFor('expired')).toBe('cancelled');
    expect(orderStatusFor('paid')).toBe('paid');
  });
});

describe('installmentOptions', () => {
  it('always offers a single payment', () => {
    expect(installmentOptions(cop('50000'), 1)).toEqual([{ count: 1, amount: cop('50000') }]);
  });

  it('offers interest-free counts up to the maximum, rounding up to whole pesos', () => {
    const options = installmentOptions(cop('100001'), 6);
    expect(options.map((o) => o.count)).toEqual([1, 3, 6]);
    expect(options[1]!.amount).toEqual(cop('33334'));
    expect(options[2]!.amount).toEqual(cop('16667'));
  });
});

describe('orderStatusFor', () => {
  it('keeps orders waiting while the PSP decides, and cancels them on expiry', () => {
    expect(orderStatusFor('payment_pending')).toBe('pending_payment');
    expect(orderStatusFor('expired')).toBe('cancelled');
    expect(orderStatusFor('paid')).toBe('paid');
  });
});
