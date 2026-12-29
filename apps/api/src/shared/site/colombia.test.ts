import {
  businessDaysToCalendar,
  colombianHolidays,
  endOfBusinessDay,
  findDepartment,
  isBusinessDay,
  zoneBetween,
} from './colombia.js';

describe('shipping zones', () => {
  it(
    'gives each pair of departments its zone, in both directions',
    {
      meta: {
        validates:
          'La zona de envío depende de los departamentos de origen y destino, y es la misma de ida que de vuelta.',
      },
    },
    () => {
      const cases = [
        ['Bogotá D.C.', 'Cundinamarca', 'local'],
        ['Antioquia', 'Antioquia', 'local'],
        ['Antioquia', 'Risaralda', 'regional'],
        ['Bogotá D.C.', 'Antioquia', 'national'],
        ['Bogotá D.C.', 'San Andrés y Providencia', 'remote'],
        ['Chocó', 'Antioquia', 'remote'],
        ['Amazonas', 'Amazonas', 'local'],
      ] as const;
      for (const [a, b, zone] of cases) {
        expect(zoneBetween(a, b), `${a} → ${b}`).toBe(zone);
        expect(zoneBetween(b, a), `${b} → ${a}`).toBe(zone);
      }
    },
  );

  it(
    'understands departments typed without accents, and unknown ones',
    {
      meta: {
        validates:
          'Las direcciones viejas, escritas a mano, también tienen zona: sin tildes, abreviadas o con un departamento desconocido.',
      },
    },
    () => {
      expect(findDepartment('  bogota ')).toBe('Bogotá D.C.');
      expect(findDepartment('VALLE')).toBe('Valle del Cauca');
      expect(findDepartment('Narnia')).toBeNull();
      expect(zoneBetween('Bogotá D.C.', 'Narnia')).toBe('national');
      expect(zoneBetween('Narnia', 'narnia')).toBe('local');
    },
  );
});

describe('business days', () => {
  it(
    'knows the public holidays, fixed, moved to Monday and tied to Easter',
    {
      meta: {
        validates:
          'Se conocen los festivos de Colombia, incluidos los que se corren al lunes y los de Semana Santa.',
      },
    },
    () => {
      const holidays = colombianHolidays(2026);
      expect([...holidays].sort()).toEqual([
        '2026-01-01',
        '2026-01-12',
        '2026-03-23',
        '2026-04-02',
        '2026-04-03',
        '2026-05-01',
        '2026-05-18',
        '2026-06-08',
        '2026-06-15',
        '2026-06-29',
        '2026-07-20',
        '2026-08-07',
        '2026-08-17',
        '2026-10-12',
        '2026-11-02',
        '2026-11-16',
        '2026-12-08',
        '2026-12-25',
      ]);
    },
  );

  it(
    'skips weekends and holidays, and counts days in Colombian time',
    {
      meta: {
        validates:
          'Los plazos se cuentan en días hábiles y hora de Colombia: no cuentan fines de semana ni festivos.',
      },
    },
    () => {
      // Wednesday 23 December 2026, 23:30 in Bogotá (already Thursday in UTC).
      const wednesdayNight = new Date('2026-12-24T04:30:00Z');
      expect(isBusinessDay(wednesdayNight)).toBe(true);
      // Thursday 24, then Friday is Christmas: the second business day is Monday 28.
      expect(businessDaysToCalendar(wednesdayNight, 2)).toBe(5);
      expect(endOfBusinessDay(wednesdayNight, 2).toISOString()).toBe('2026-12-29T04:59:59.999Z');
      expect(isBusinessDay(new Date('2026-12-25T15:00:00Z'))).toBe(false);
      expect(isBusinessDay(new Date('2026-12-26T15:00:00Z'))).toBe(false);
    },
  );
});
