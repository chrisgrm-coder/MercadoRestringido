import { Money } from '@mr/money';
import { DEFAULT_SITE, SITES } from '@/i18n/config';

const CURRENCY = SITES[DEFAULT_SITE].currency;

/** Largest picture the API accepts; checked before uploading (the proxy cuts bigger bodies). */
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024;
export const MAX_PICTURES = 12;
export const MAX_VARIATIONS = 50;
export const TITLE_MIN = 10;
export const TITLE_MAX = 60;

export interface CombinationPart {
  attributeId: string;
  value: string;
}

/**
 * Every combination of the chosen values, in attribute order:
 * [{color: [Negro, Blanco]}, {size: [40]}] -> [[Negro, 40], [Blanco, 40]].
 * Attributes without values are left out; no values at all gives no combinations.
 */
export function combinations(
  dimensions: readonly { attributeId: string; values: readonly string[] }[],
): CombinationPart[][] {
  const used = dimensions.filter((dimension) => dimension.values.length > 0);
  if (used.length === 0) return [];
  return used.reduce<CombinationPart[][]>(
    (acc, { attributeId, values }) =>
      acc.flatMap((parts) => values.map((value) => [...parts, { attributeId, value }])),
    [[]],
  );
}

/** A stable key for a combination in form state: "color=Negro|size=40". */
export function comboKey(combination: readonly CombinationPart[]): string {
  return combination.map((part) => `${part.attributeId}=${part.value}`).join('|');
}

/**
 * Whole pesos typed by a person ("129.900", "$ 129900", "129 900") as minor units of the site
 * currency, or null when it is not a positive whole amount.
 */
export function pesosToMinor(text: string): string | null {
  const digits = text.replace(/[\s$.]/g, '');
  if (!/^\d{1,12}$/.test(digits) || /^0+$/.test(digits)) return null;
  return Money.fromMajor(digits, CURRENCY).amount.toString();
}

/** A minor-unit amount of the site currency as a money DTO. */
export function siteMoney(minor: string): { amount: string; currency: typeof CURRENCY } {
  return { amount: minor, currency: CURRENCY };
}

/** A whole number of units, 0 to 99,999, or null. */
export function parseUnits(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  return Number(trimmed);
}

/** Adds a value to a list unless it is already there (ignoring case and accents). */
export function addValue(values: readonly string[], value: string): string[] {
  const clean = value.trim().replace(/\s+/g, ' ');
  if (!clean) return [...values];
  const norm = (v: string) =>
    v
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase();
  return values.some((existing) => norm(existing) === norm(clean))
    ? [...values]
    : [...values, clean];
}

/** Moves the item at `from` one place left (-1) or right (+1). */
export function move<T>(items: readonly T[], from: number, step: -1 | 1): T[] {
  const to = from + step;
  if (to < 0 || to >= items.length) return [...items];
  const copy = [...items];
  [copy[from], copy[to]] = [copy[to]!, copy[from]!];
  return copy;
}
