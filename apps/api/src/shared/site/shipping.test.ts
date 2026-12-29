import { Money } from '@mr/money';
import {
  deliveryEstimate,
  dispatchGivenUpAt,
  isFreeShipping,
  missingForFreeShipping,
  sellerShippingFor,
  shippingFor,
} from './shipping.js';

describe('simulated shipping', () => {
  it(
    'charges the seller for what is free for the buyer',
    {
      meta: {
        validates:
          'Desde $ 79.900 el envío lo paga el vendedor, con la misma tarifa de la zona; por debajo, no paga nada.',
      },
    },
    () => {
      const at = (major: string, zone: 'local' | 'remote') =>
        sellerShippingFor(Money.fromMajor(major, 'COP'), zone).toMajorString();
      expect(at('79899', 'remote')).toBe('0.00');
      expect(at('79900', 'local')).toBe('9900.00');
      expect(at('79900', 'remote')).toBe('29900.00');
    },
  );

  it(
    'gives a sale up three business days after its dispatch deadline',
    {
      meta: {
        validates:
          'Una venta sin despachar se da por perdida tres días hábiles después de su plazo, sin contar fines de semana.',
      },
    },
    () => {
      // Deadline: end of Thursday 17 in Colombia; Friday, Monday and Tuesday 22 count.
      expect(dispatchGivenUpAt(new Date('2026-12-18T04:59:59.999Z')).toISOString()).toBe(
        '2026-12-23T04:59:59.999Z',
      );
    },
  );

  it(
    'charges the local rate below the threshold and nothing from it on',
    {
      meta: {
        validates:
          'El envío dentro de la misma zona cuesta $ 9.900 hasta $ 79.899 y es gratis desde $ 79.900.',
      },
    },
    () => {
      expect(shippingFor(Money.fromMajor('79899', 'COP'), 'local').toMajorString()).toBe('9900.00');
      expect(shippingFor(Money.fromMajor('79900', 'COP'), 'local').isZero()).toBe(true);
    },
  );

  it(
    'charges more the farther the zone, and nothing anywhere from the threshold on',
    {
      meta: {
        validates:
          'El envío cuesta más cuanto más lejos va: $ 9.900, $ 12.900, $ 16.900 y $ 29.900; desde $ 79.900 es gratis a todo el país.',
      },
    },
    () => {
      const zones = ['local', 'regional', 'national', 'remote'] as const;
      const below = zones.map((zone) => shippingFor(Money.fromMajor('50000', 'COP'), zone));
      expect(below.map((rate) => rate.toMajorString())).toEqual([
        '9900.00',
        '12900.00',
        '16900.00',
        '29900.00',
      ]);
      for (const zone of zones) {
        expect(shippingFor(Money.fromMajor('79900', 'COP'), zone).isZero()).toBe(true);
      }
    },
  );

  it(
    'estimates the delivery day from the handling and transit business days',
    {
      meta: {
        validates:
          'La fecha estimada suma los días hábiles del vendedor para despachar y los del viaje según la zona.',
      },
    },
    () => {
      const monday = new Date('2026-12-14T15:00:00Z');
      // 2 business days to hand it over + 1 in the same area: Thursday 17.
      expect(deliveryEstimate(monday, 'local').toISOString()).toBe('2026-12-18T04:59:59.999Z');
      // 2 + 4, over a weekend: Tuesday 22.
      expect(deliveryEstimate(monday, 'national').toISOString()).toBe('2026-12-23T04:59:59.999Z');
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
      expect(() => shippingFor(Money.fromMajor('10', 'USD'), 'local')).toThrow(RangeError);
    },
  );
});
