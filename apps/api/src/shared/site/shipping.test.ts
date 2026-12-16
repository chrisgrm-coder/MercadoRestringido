import { Money } from '@mr/money';
import { isFreeShipping, missingForFreeShipping, shippingFor } from './shipping.js';

describe('simulated shipping', () => {
  it(
    'charges the flat fee below the threshold and nothing from it on',
    { meta: { validates: 'El envío cuesta $ 9.900 hasta $ 79.899 y es gratis desde $ 79.900.' } },
    () => {
      expect(shippingFor(Money.fromMajor('79899', 'COP')).toMajorString()).toBe('9900.00');
      expect(shippingFor(Money.fromMajor('79900', 'COP')).isZero()).toBe(true);
    },
  );

  it(
    'tells whether one unit ships for free',
    {
      meta: {
        validates:
          'Se sabe si una sola unidad del producto ya alcanza el mínimo para el envío gratis.',
      },
    },
    () => {
      expect(isFreeShipping(Money.fromMajor('24900', 'COP'))).toBe(false);
      expect(isFreeShipping(Money.fromMajor('129900', 'COP'))).toBe(true);
    },
  );

  it(
    'says how much is missing for free shipping',
    {
      meta: {
        validates:
          'Se informa cuánto falta agregar para tener envío gratis, y nada si ya se alcanzó.',
      },
    },
    () => {
      expect(missingForFreeShipping(Money.fromMajor('67600', 'COP'))?.toMajorString()).toBe(
        '12300.00',
      );
      expect(missingForFreeShipping(Money.fromMajor('79900', 'COP'))).toBeNull();
      expect(missingForFreeShipping(Money.fromMajor('0', 'COP'))?.toMajorString()).toBe('79900.00');
    },
  );

  it(
    'refuses currencies without rates',
    { meta: { validates: 'No se calcula envío en monedas sin tarifa definida.' } },
    () => {
      expect(() => shippingFor(Money.fromMajor('10', 'USD'))).toThrow(RangeError);
    },
  );
});
