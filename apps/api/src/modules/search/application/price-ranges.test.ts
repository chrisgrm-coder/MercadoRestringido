import { roundPrice, suggestPriceRanges } from './price-ranges.js';

describe('roundPrice', () => {
  it(
    'rounds a price to two significant digits',
    {
      meta: {
        validates:
          'Los límites de los rangos de precio se redondean a cifras fáciles de leer, como $ 110.000.',
      },
    },
    () => {
      expect(roundPrice(113_412)).toBe(110_000);
      expect(roundPrice(857_000)).toBe(860_000);
      expect(roundPrice(48)).toBe(48);
      expect(roundPrice(0)).toBe(0);
    },
  );
});

describe('suggestPriceRanges', () => {
  it(
    'splits a skewed range on a logarithmic scale',
    {
      meta: {
        validates:
          'Los filtros sugieren tres rangos de precio útiles aunque haya muchos productos baratos y pocos muy caros.',
      },
    },
    () => {
      expect(suggestPriceRanges(14_900, 6_499_000)).toEqual([
        { min: null, max: 110_000 },
        { min: 110_000, max: 860_000 },
        { min: 860_000, max: null },
      ]);
    },
  );

  it(
    'gives nothing when the prices are too close or there is only one',
    {
      meta: {
        validates: 'No se sugieren rangos de precio si los productos cuestan casi lo mismo.',
      },
    },
    () => {
      expect(suggestPriceRanges(100_000, 100_000)).toEqual([]);
      expect(suggestPriceRanges(99_900, 101_900)).toEqual([]);
    },
  );
});
