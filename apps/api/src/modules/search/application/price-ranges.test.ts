import { roundPrice, suggestPriceRanges } from './price-ranges.js';

describe('roundPrice', () => {
  it('keeps two significant digits', () => {
    expect(roundPrice(113_412)).toBe(110_000);
    expect(roundPrice(857_000)).toBe(860_000);
    expect(roundPrice(48)).toBe(48);
    expect(roundPrice(0)).toBe(0);
  });
});

describe('suggestPriceRanges', () => {
  it('splits a skewed range on a logarithmic scale', () => {
    expect(suggestPriceRanges(14_900, 6_499_000)).toEqual([
      { min: null, max: 110_000 },
      { min: 110_000, max: 860_000 },
      { min: 860_000, max: null },
    ]);
  });

  it('gives nothing when the prices are too close or there is only one', () => {
    expect(suggestPriceRanges(100_000, 100_000)).toEqual([]);
    expect(suggestPriceRanges(99_900, 101_900)).toEqual([]);
  });
});
