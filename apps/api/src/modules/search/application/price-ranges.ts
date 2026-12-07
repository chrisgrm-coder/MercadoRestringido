import type { PriceRange } from './search-index.js';

/** Rounds to two significant digits, so ranges read like "Hasta $ 110.000". */
export function roundPrice(value: number): number {
  if (value <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.round(value / step) * step;
}

/**
 * Three suggested price ranges for a result set, like Mercado Libre's "Hasta… / … a … / Más
 * de…". Prices are skewed (many cheap items, few expensive ones), so the cut points split the
 * range on a logarithmic scale. Returns [] when the prices are too close to split.
 */
export function suggestPriceRanges(min: number, max: number): PriceRange[] {
  if (!(min >= 0 && max > min)) return [];
  const low = Math.max(min, 1);
  const ratio = max / low;
  const first = roundPrice(low * ratio ** (1 / 3));
  const second = roundPrice(low * ratio ** (2 / 3));
  if (!(first > min && second > first && second < max)) return [];
  return [
    { min: null, max: first },
    { min: first, max: second },
    { min: second, max: null },
  ];
}
