/**
 * ISO 4217 currencies supported by the marketplace, with their minor-unit exponent.
 * The site runs with a single configurable currency (SITE_CURRENCY), but money values
 * always carry their currency so mixing them is caught at runtime.
 */
export const CURRENCIES = {
  ARS: { exponent: 2 },
  MXN: { exponent: 2 },
  USD: { exponent: 2 },
  BRL: { exponent: 2 },
  CLP: { exponent: 0 },
  COP: { exponent: 2 },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.hasOwn(CURRENCIES, value);
}

export function exponentOf(currency: CurrencyCode): number {
  return CURRENCIES[currency].exponent;
}
