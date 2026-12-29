import { COLOMBIA_DEPARTMENTS, type ColombiaDepartment } from '@mr/contracts';

/**
 * Simulated shipping zones. Colombian buyers rarely use postal codes, so the zone comes from
 * the departments of origin and destination.
 */
export type ShippingZone = 'local' | 'regional' | 'national' | 'remote';

/** Used when someone has no address yet: a seller ships from, and a guest receives in, Bogotá. */
export const DEFAULT_DEPARTMENT: ColombiaDepartment = 'Bogotá D.C.';

type Region = 'centre' | 'northwest' | 'northeast' | 'caribbean' | 'pacific' | 'plains' | 'remote';

const REGIONS: Record<ColombiaDepartment, Region> = {
  'Bogotá D.C.': 'centre',
  Cundinamarca: 'centre',
  Boyacá: 'centre',
  Tolima: 'centre',
  Huila: 'centre',
  Antioquia: 'northwest',
  Caldas: 'northwest',
  Risaralda: 'northwest',
  Quindío: 'northwest',
  Santander: 'northeast',
  'Norte de Santander': 'northeast',
  Atlántico: 'caribbean',
  Bolívar: 'caribbean',
  Magdalena: 'caribbean',
  Cesar: 'caribbean',
  Córdoba: 'caribbean',
  Sucre: 'caribbean',
  'La Guajira': 'caribbean',
  'Valle del Cauca': 'pacific',
  Cauca: 'pacific',
  Nariño: 'pacific',
  Meta: 'plains',
  Casanare: 'plains',
  Arauca: 'plains',
  // Reached by air or river, or with few roads.
  Amazonas: 'remote',
  Caquetá: 'remote',
  Chocó: 'remote',
  Guainía: 'remote',
  Guaviare: 'remote',
  Putumayo: 'remote',
  'San Andrés y Providencia': 'remote',
  Vaupés: 'remote',
  Vichada: 'remote',
};

const ALIASES: Record<string, ColombiaDepartment> = {
  bogota: 'Bogotá D.C.',
  'distrito capital': 'Bogotá D.C.',
  valle: 'Valle del Cauca',
  guajira: 'La Guajira',
  'san andres': 'San Andrés y Providencia',
};

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();

const BY_NAME = new Map(COLOMBIA_DEPARTMENTS.map((name) => [normalize(name), name]));

/** The department someone typed, whatever its accents or case; null if it is not one. */
export function findDepartment(text: string): ColombiaDepartment | null {
  const key = normalize(text);
  return BY_NAME.get(key) ?? ALIASES[key] ?? null;
}

/** Bogotá lies inside Cundinamarca: for a carrier they are the same place. */
const metro = (name: ColombiaDepartment) => (name === 'Bogotá D.C.' ? 'Cundinamarca' : name);

/**
 * The zone between two departments. Addresses saved before the form had a fixed list may hold
 * anything: an unknown department is priced as any other region of the country.
 */
export function zoneBetween(origin: string, destination: string): ShippingZone {
  const from = findDepartment(origin);
  const to = findDepartment(destination);
  if (!from || !to) return normalize(origin) === normalize(destination) ? 'local' : 'national';
  if (metro(from) === metro(to)) return 'local';
  if (REGIONS[from] === 'remote' || REGIONS[to] === 'remote') return 'remote';
  return REGIONS[from] === REGIONS[to] ? 'regional' : 'national';
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Colombia is UTC-5 all year round. */
const UTC_OFFSET_MS = 5 * HOUR_MS;

/** An instant at `hour` (may have decimals) of the Colombian day `days` after the one of `at`. */
export function colombianTime(at: Date, days: number, hour: number): Date {
  return new Date(startOfDay(at) + days * DAY_MS + Math.round(hour * HOUR_MS));
}

/** The last millisecond of the Colombian day `days` business days after the one of `at`. */
export function endOfBusinessDay(at: Date, days: number): Date {
  return new Date(startOfDay(at) + (businessDaysToCalendar(at, days) + 1) * DAY_MS - 1);
}

/** How many calendar days it takes for `days` business days to pass, starting the next day. */
export function businessDaysToCalendar(at: Date, days: number): number {
  let calendar = 0;
  for (let left = days; left > 0;) {
    calendar++;
    if (isBusinessDay(colombianTime(at, calendar, 12))) left--;
  }
  return calendar;
}

/** Monday to Friday, except public holidays. */
export function isBusinessDay(at: Date): boolean {
  const local = new Date(at.getTime() - UTC_OFFSET_MS);
  const weekday = local.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return !colombianHolidays(local.getUTCFullYear()).has(local.toISOString().slice(0, 10));
}

const HOLIDAYS = new Map<number, Set<string>>();

/** Colombia's 18 public holidays of a year, as ISO dates ("2026-12-25"). */
export function colombianHolidays(year: number): Set<string> {
  const known = HOLIDAYS.get(year);
  if (known) return known;
  const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
  const fixed = (month: number, day: number) => Date.UTC(year, month - 1, day);
  /** The "Emiliani law" moves most holidays to the next Monday. */
  const toMonday = (time: number) => time + ((8 - new Date(time).getUTCDay()) % 7) * DAY_MS;
  const easter = easterSunday(year);
  const holidays = new Set(
    [
      ...[fixed(1, 1), fixed(5, 1), fixed(7, 20), fixed(8, 7), fixed(12, 8), fixed(12, 25)],
      ...[
        [1, 6],
        [3, 19],
        [6, 29],
        [8, 15],
        [10, 12],
        [11, 1],
        [11, 11],
      ].map(([month, day]) => toMonday(fixed(month!, day!))),
      // Holy Thursday and Friday; Ascension, Corpus Christi and Sacred Heart on their Mondays.
      ...[-3, -2, 43, 64, 71].map((days) => easter + days * DAY_MS),
    ].map(iso),
  );
  HOLIDAYS.set(year, holidays);
  return holidays;
}

/** Gregorian Easter (Meeus/Jones/Butcher). */
function easterSunday(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Midnight (UTC milliseconds) of the Colombian day an instant falls on. */
function startOfDay(at: Date): number {
  const local = at.getTime() - UTC_OFFSET_MS;
  return Math.floor(local / DAY_MS) * DAY_MS + UTC_OFFSET_MS;
}
