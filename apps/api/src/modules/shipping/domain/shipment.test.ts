import { isLate, planItinerary } from './shipment.js';

const friday = new Date('2026-12-18T20:00:00Z'); // 15:00 in Bogotá

describe('planItinerary', () => {
  it(
    'delivers after the business days of the zone, in working hours, always in order',
    {
      meta: {
        validates:
          'La transportadora entrega según los días hábiles de la zona, entre las 10 a. m. y las 6 p. m., y sus pasos siempre van en orden.',
      },
    },
    () => {
      const days = { local: '2026-12-21', regional: '2026-12-22', national: '2026-12-24' } as const;
      for (const [zone, day] of Object.entries(days)) {
        for (const trackingNumber of ['MR1000000000', 'MR1000000479', 'MR1000000999']) {
          const plan = planItinerary({
            dispatchedAt: friday,
            zone: zone as keyof typeof days,
            trackingNumber,
          });
          const times = plan.map(({ at }) => at.getTime());
          expect([...times].sort((a, b) => a - b)).toEqual(times);
          const delivered = plan.at(-1)!;
          expect(delivered.step).toBe('delivered');
          const local = new Date(delivered.at.getTime() - 5 * 3_600_000).toISOString();
          expect(local.slice(0, 10)).toBe(day);
          expect(Number(local.slice(11, 13))).toBeGreaterThanOrEqual(10);
          expect(Number(local.slice(11, 13))).toBeLessThan(18);
        }
      }
    },
  );

  it(
    'has no trip between cities within the same area, and repeats the same plan',
    {
      meta: {
        validates:
          'Un envío dentro de la misma zona no viaja entre ciudades, y el plan de un paquete no cambia al recalcularlo.',
      },
    },
    () => {
      const input = {
        dispatchedAt: friday,
        zone: 'local',
        trackingNumber: 'MR1234567890',
      } as const;
      expect(planItinerary(input).map(({ step }) => step)).toEqual([
        'picked_up',
        'in_hub',
        'out_for_delivery',
        'delivered',
      ]);
      expect(planItinerary(input)).toEqual(planItinerary(input));
    },
  );
});

describe('isLate', () => {
  it(
    'is late when the package was not handed over by the deadline',
    {
      meta: {
        validates:
          'Un despacho está atrasado si pasa la fecha límite sin entregarse a la transportadora; si se entregó a tiempo, nunca lo está.',
      },
    },
    () => {
      const handlingDeadline = new Date('2026-12-19T04:59:59Z');
      const before = new Date('2026-12-18T20:00:00Z');
      const after = new Date('2026-12-20T20:00:00Z');
      const waiting = { status: 'handling', handlingDeadline, dispatchedAt: null };
      expect(isLate(waiting, before)).toBe(false);
      expect(isLate(waiting, after)).toBe(true);
      expect(isLate({ ...waiting, status: 'shipped', dispatchedAt: before }, after)).toBe(false);
      expect(isLate({ ...waiting, status: 'shipped', dispatchedAt: after }, after)).toBe(true);
      expect(isLate({ ...waiting, status: 'cancelled' }, after)).toBe(false);
    },
  );
});
