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
  it(
    'charges the percentage above the fixed-fee threshold',
    {
      meta: {
        validates:
          'Desde $ 60.000, al vendedor solo se le cobra el porcentaje de comisión, sin costo fijo.',
      },
    },
    () => {
      const { fee, fixedFee, net } = saleFee(cop('100000'), rule());
      expect(fee.equals(cop('12000'))).toBe(true);
      expect(fixedFee).toBeNull();
      expect(net.equals(cop('88000'))).toBe(true);
    },
  );

  it(
    'adds the fixed fee per unit below the threshold',
    {
      meta: {
        validates:
          'Por debajo de $ 60.000, a la comisión porcentual se le suma un costo fijo por unidad vendida.',
      },
    },
    () => {
      const { fee, fixedFee } = saleFee(cop('50000'), rule());
      expect(fee.equals(cop('8900'))).toBe(true); // 6,000 + 2,900
      expect(fixedFee?.equals(cop('2900'))).toBe(true);
    },
  );

  it(
    'rounds half-even to whole pesos',
    {
      meta: {
        validates:
          'La comisión se cobra en pesos enteros; si cae justo en medio peso, se redondea al peso par.',
      },
    },
    () => {
      // 1,650 bp of COP 92,900 = 15,328.50 -> 15,328; of 92,700 = 15,295.50 -> 15,296
      const free = rule({ rateBp: 1650, fixedFee: cop('0') });
      expect(saleFee(cop('92900'), free).fee.equals(cop('15328'))).toBe(true);
      expect(saleFee(cop('92700'), free).fee.equals(cop('15296'))).toBe(true);
      // 1,200 bp of COP 999.99 = 119.99988 -> 120, and the seller keeps 879.99
      const { fee, net } = saleFee(cop('999.99'), rule({ fixedFee: cop('0') }));
      expect(fee.equals(cop('120'))).toBe(true);
      expect(net.equals(cop('879.99'))).toBe(true);
    },
  );

  it(
    'never charges more than the price',
    {
      meta: {
        validates:
          'La comisión nunca supera el precio del producto: en ventas muy baratas el vendedor recibe cero, nunca un valor negativo.',
      },
    },
    () => {
      const { fee, net } = saleFee(cop('1000'), rule());
      expect(fee.equals(cop('1000'))).toBe(true);
      expect(net.isZero()).toBe(true);
    },
  );
});

describe('pickFeeRule', () => {
  const rules = [
    rule({ categoryId: null, rateBp: 1200 }),
    rule({ categoryId: 'electronics', rateBp: 1100 }),
    rule({ categoryId: 'electronics-phones', rateBp: 1000 }),
    rule({ listingType: 'premium', categoryId: null, rateBp: 1650 }),
  ];

  it(
    'prefers the leaf, then the root, then the default',
    {
      meta: {
        validates:
          'La comisión que aplica es la de la subcategoría; si no tiene, la de la categoría principal; si tampoco, la general.',
      },
    },
    () => {
      expect(pickFeeRule(rules, 'classic', ['electronics-phones', 'electronics'])?.rateBp).toBe(
        1000,
      );
      expect(pickFeeRule(rules, 'classic', ['electronics-tv', 'electronics'])?.rateBp).toBe(1100);
      expect(pickFeeRule(rules, 'classic', ['home-kitchen', 'home'])?.rateBp).toBe(1200);
      expect(pickFeeRule(rules, 'premium', ['electronics-phones', 'electronics'])?.rateBp).toBe(
        1650,
      );
    },
  );

  it(
    'returns null when nothing matches',
    {
      meta: {
        validates:
          'Si no hay ninguna tarifa de comisión configurada, el sistema lo informa en lugar de inventar una.',
      },
    },
    () => {
      expect(pickFeeRule([], 'classic', ['home'])).toBeNull();
    },
  );
});
