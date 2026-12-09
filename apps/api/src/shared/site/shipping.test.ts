import { Money } from '@mr/money';
import { isFreeShipping, missingForFreeShipping, shippingFor } from './shipping.js';

describe('simulated shipping', () => {
  it('charges the flat fee below the threshold and nothing from it on', () => {
    expect(shippingFor(Money.fromMajor('79899', 'COP')).toMajorString()).toBe('9900.00');
    expect(shippingFor(Money.fromMajor('79900', 'COP')).isZero()).toBe(true);
  });

  it('tells whether one unit ships for free', () => {
    expect(isFreeShipping(Money.fromMajor('24900', 'COP'))).toBe(false);
    expect(isFreeShipping(Money.fromMajor('129900', 'COP'))).toBe(true);
  });

  it('says how much is missing for free shipping', () => {
    expect(missingForFreeShipping(Money.fromMajor('67600', 'COP'))?.toMajorString()).toBe(
      '12300.00',
    );
    expect(missingForFreeShipping(Money.fromMajor('79900', 'COP'))).toBeNull();
    expect(missingForFreeShipping(Money.fromMajor('0', 'COP'))?.toMajorString()).toBe('79900.00');
  });

  it('refuses currencies without rates', () => {
    expect(() => shippingFor(Money.fromMajor('10', 'USD'))).toThrow(RangeError);
  });
});
