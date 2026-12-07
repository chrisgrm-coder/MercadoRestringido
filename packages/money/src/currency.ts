/**
 * ISO 4217 currencies supported by the marketplace, with their minor-unit exponent.
 * The site runs with a single configurable currency (SITE_CURRENCY), but money values
 * always carry their currency so mixing them is caught at runtime.
 *
 * `cashUnit` is the smallest amount used in practice, in minor units: Colombian prices and
 * fees are whole pesos although COP has cents on paper.
 */
export const CURRENCIES = {
  ARS: { exponent: 2, cashUnit: 1 },
  MXN: { exponent: 2, cashUnit: 1 },
  USD: { exponent: 2, cashUnit: 1 },
  BRL: { exponent: 2, cashUnit: 1 },
  CLP: { exponent: 0, cashUnit: 1 },
  COP: { exponent: 2, cashUnit: 100 },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.hasOwn(CURRENCIES, value);
}

export function exponentOf(currency: CurrencyCode): number {
  return CURRENCIES[currency].exponent;
}

/** The smallest amount used in practice, in minor units (100 for COP: whole pesos). */
export function cashUnitOf(currency: CurrencyCode): number {
  return CURRENCIES[currency].cashUnit;
}
