import { Money } from '@mr/money';
import { discountPercent, installmentPlan } from './pricing.js';

const cop = (major: string) => Money.fromMajor(major, 'COP');

describe('discountPercent', () => {
  it(
    'rounds the discount to a whole percent',
    { meta: { validates: 'El descuento se calcula como porcentaje entero, por ejemplo 19 %.' } },
    () => {
      expect(discountPercent(cop('129900'), cop('159900'))).toBe(19);
      expect(discountPercent(cop('75'), cop('100'))).toBe(25);
    },
  );

  it(
    'gives no percentage when there is no real discount',
    {
      meta: {
        validates:
          'No se muestra descuento si no hay precio anterior o si el precio anterior no es mayor que el actual.',
      },
    },
    () => {
      expect(discountPercent(cop('100'), null)).toBeNull();
      expect(discountPercent(cop('100'), cop('100'))).toBeNull();
      expect(discountPercent(cop('120'), cop('100'))).toBeNull();
    },
  );
});

describe('installmentPlan', () => {
  it(
    'picks the count by price and splits without losing a peso',
    {
      meta: {
        validates:
          'La cantidad de cuotas depende del precio (3, 6 o 12) y el valor de cada cuota cubre el total sin perder pesos.',
      },
    },
    () => {
      const plan = installmentPlan(cop('1299900'))!;
      expect(plan.count).toBe(12);
      expect(plan.amount.toMajorString()).toBe('108325.00');
      // 259,900 / 6 = 43,316.67: whole pesos, so the first ones are 43,317
      expect(installmentPlan(cop('259900'))?.amount.toMajorString()).toBe('43317.00');
      expect(installmentPlan(cop('259900'))?.count).toBe(6);
      expect(installmentPlan(cop('64900'))?.count).toBe(3);
    },
  );

  it(
    'offers no installments for cheap items',
    { meta: { validates: 'Los productos baratos, como uno de $ 24.900, no muestran cuotas.' } },
    () => {
      expect(installmentPlan(cop('24900'))).toBeNull();
    },
  );
});
