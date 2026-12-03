/**
 * Sites work like Mercado Libre's country sites: each one has its own language and currency.
 * Only Colombia exists today; adding a site means adding an entry here and a dictionary.
 * Multi-site routing (a `[site]` segment detected in proxy.ts) is not built yet.
 */
export const SITES = {
  CO: { locale: 'es-CO', currency: 'COP', country: 'CO' },
} as const;

export type SiteId = keyof typeof SITES;
export type Locale = (typeof SITES)[SiteId]['locale'];

export const DEFAULT_SITE: SiteId = 'CO';
export const DEFAULT_LOCALE: Locale = SITES[DEFAULT_SITE].locale;
