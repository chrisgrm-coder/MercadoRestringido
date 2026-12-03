import type { MoneyDto } from '@mr/contracts';
import { Money } from '@mr/money';

const LOCALE = 'en-US';

/** Formats a money DTO (integer minor units) for display, e.g. "ARS 389,999.00". */
export function formatMoney(value: MoneyDto): string {
  return Money.fromJSON(value).format(LOCALE);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

/** Keeps `next` redirects on this site (no open redirects to other origins). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  return next;
}
