import type { MoneyDto } from '@mr/contracts';
import { Money } from '@mr/money';
import { DEFAULT_LOCALE, DEFAULT_SITE, SITES } from '@/i18n/config';

const LOCALE = DEFAULT_LOCALE;

/** Formats a money DTO (integer minor units) for display, e.g. "$ 1.299.900" in es-CO. */
export function formatMoney(value: MoneyDto): string {
  return Money.fromJSON(value).format(LOCALE, { hideZeroFraction: true });
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

/** Only the time of day, e.g. "3:45 p. m.". */
export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, { timeStyle: 'short' }).format(new Date(iso));
}

/** A day without the time, e.g. "7 de diciembre de 2026". */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long' }).format(new Date(iso));
}

/** A nearby day, e.g. "jueves, 17 de diciembre", as it is in Colombia wherever this runs. */
export function formatWeekday(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Bogota',
  }).format(new Date(iso));
}

/** Keeps `next` redirects on this site (no open redirects to other origins). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  return next;
}

/** Formats a whole amount in the site currency's major units, e.g. 110000 -> "$ 110.000". */
export function formatMajor(value: number): string {
  return Money.fromMajor(String(Math.round(value)), SITES[DEFAULT_SITE].currency).format(LOCALE, {
    hideZeroFraction: true,
  });
}
