import { Money } from '@mr/money';
import { priceOrder } from './order.js';

describe('priceOrder', () => {
  it(
    'adds the flat shipping fee below the free-shipping threshold',
    { meta: { validates: 'Las compras por debajo de $ 79.900 pagan un envío fijo de $ 9.900.' } },
    () => {
      const pricing = priceOrder(Money.fromMajor('19900', 'COP'), 2);
      expect(pricing.subtotal.toMajorString()).toBe('39800.00');
      expect(pricing.shipping.toMajorString()).toBe('9900.00');
      expect(pricing.total.toMajorString()).toBe('49700.00');
    },
  );

  it(
    'ships for free from the threshold on',
    { meta: { validates: 'Desde $ 79.900, justo en el límite, el envío es gratis.' } },
    () => {
      const pricing = priceOrder(Money.fromMajor('39950', 'COP'), 2);
      expect(pricing.shipping.isZero()).toBe(true);
      expect(pricing.total.toMajorString()).toBe('79900.00');
    },
  );

  it(
    'uses the rates of the price currency',
    {
      meta: {
        validates:
          'TODO(negocio): un precio en pesos argentinos usa su propia tarifa de envío (2.500). Confirmar si esa moneda y esa tarifa aplican, porque el sitio solo vende en COP.',
      },
    },
    () => {
      expect(priceOrder(Money.fromMajor('100', 'ARS'), 1).shipping.toMajorString()).toBe('2500.00');
    },
  );

  it(
    'refuses currencies without shipping rates',
    {
      meta: {
        validates: 'No se puede calcular una compra en una moneda sin tarifa de envío definida.',
      },
    },
    () => {
      expect(() => priceOrder(Money.fromMajor('10', 'USD'), 1)).toThrow(RangeError);
    },
  );

  it(
    'rejects non-positive quantities',
    { meta: { validates: 'No se puede comprar una cantidad de cero unidades.' } },
    () => {
      expect(() => priceOrder(Money.fromMajor('10', 'COP'), 0)).toThrow(RangeError);
    },
  );
});
