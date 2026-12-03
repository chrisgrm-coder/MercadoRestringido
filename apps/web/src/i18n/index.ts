import { DEFAULT_LOCALE, type Locale } from './config';
import { esCO } from './dictionaries/es-CO';

export { DEFAULT_LOCALE, DEFAULT_SITE, SITES, type Locale, type SiteId } from './config';

/** The shape every language must provide (derived from the es-CO source dictionary). */
export type Dictionary = typeof esCO;

const DICTIONARIES: Record<Locale, Dictionary> = { 'es-CO': esCO };

/**
 * The storefront copy for a locale. Static data, so server and client components can both
 * call it; once there is more than one site, the locale will come from the route.
 */
export function getDictionary(locale: Locale = DEFAULT_LOCALE): Dictionary {
  return DICTIONARIES[locale];
}

/** Fills `{name}` placeholders: fill('Página {page}', { page: 2 }) -> "Página 2". */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** Picks the singular or plural template and fills `{count}`. */
export function plural(count: number, one: string, other: string): string {
  return fill(count === 1 ? one : other, { count });
}

/**
 * User-facing message for an API problem (`code`) or a Better Auth error (`code`).
 * Never shows the API's English `detail`.
 */
export function errorMessage(
  error: { code?: string | undefined; status?: number | undefined } | null | undefined,
  dictionary: Dictionary = getDictionary(),
): string {
  const codes = dictionary.errors.codes;
  if (error?.code && codes[error.code]) return codes[error.code]!;
  if (error?.status === 401) return dictionary.errors.unauthorized;
  return dictionary.errors.generic;
}
