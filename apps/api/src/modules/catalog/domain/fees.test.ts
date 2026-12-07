import { Money } from '@mr/money';
import { describe, expect, it } from 'vitest';
import { type FeeRule, pickFeeRule, saleFee } from './fees.js';

const cop = (major: string) => Money.fromMajor(major, 'COP');

const rule = (overrides: Partial<FeeRule> = {}): FeeRule => ({
  listingType: 'classic',
  categoryId: null,
  rateBp: 1200,
  fixedFee: cop('2900'),
  fixedFeeBelow: cop('60000'),
  ...overrides,
});

describe('saleFee', () => {
  it('charges the percentage above the fixed-fee threshold', () => {
    const { fee, fixedFee, net } = saleFee(cop('100000'), rule());
    expect(fee.equals(cop('12000'))).toBe(true);
    expect(fixedFee).toBeNull();
    expect(net.equals(cop('88000'))).toBe(true);
  });

  it('adds the fixed fee per unit below the threshold', () => {
    const { fee, fixedFee } = saleFee(cop('50000'), rule());
    expect(fee.equals(cop('8900'))).toBe(true); // 6,000 + 2,900
    expect(fixedFee?.equals(cop('2900'))).toBe(true);
  });

  it('rounds half-even to the minor unit', () => {
    // 1,650 bp of COP 999.99 = 164.99835 -> 165.00
    const { fee } = saleFee(cop('999.99'), rule({ rateBp: 1650, fixedFee: cop('0') }));
    expect(fee.equals(cop('165'))).toBe(true);
  });

  it('never charges more than the price', () => {
    const { fee, net } = saleFee(cop('1000'), rule());
    expect(fee.equals(cop('1000'))).toBe(true);
    expect(net.isZero()).toBe(true);
  });
});

describe('pickFeeRule', () => {
  const rules = [
    rule({ categoryId: null, rateBp: 1200 }),
    rule({ categoryId: 'electronics', rateBp: 1100 }),
    rule({ categoryId: 'electronics-phones', rateBp: 1000 }),
    rule({ listingType: 'premium', categoryId: null, rateBp: 1650 }),
  ];

  it('prefers the leaf, then the root, then the default', () => {
    expect(pickFeeRule(rules, 'classic', ['electronics-phones', 'electronics'])?.rateBp).toBe(1000);
    expect(pickFeeRule(rules, 'classic', ['electronics-tv', 'electronics'])?.rateBp).toBe(1100);
    expect(pickFeeRule(rules, 'classic', ['home-kitchen', 'home'])?.rateBp).toBe(1200);
    expect(pickFeeRule(rules, 'premium', ['electronics-phones', 'electronics'])?.rateBp).toBe(1650);
  });

  it('returns null when nothing matches', () => {
    expect(pickFeeRule([], 'classic', ['home'])).toBeNull();
  });
});
