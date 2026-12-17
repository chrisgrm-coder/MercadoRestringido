import type { ShipmentStatus, ShipmentStep } from '@mr/contracts';
import {
  businessDaysToCalendar,
  colombianTime,
  type ShippingZone,
} from '../../../shared/site/colombia.js';
import { TRANSIT_BUSINESS_DAYS } from '../../../shared/site/shipping.js';

/** The status a shipment is in once it reaches a step. */
export const STATUS_OF_STEP: Record<ShipmentStep, ShipmentStatus> = {
  ready_to_print: 'handling',
  label_printed: 'ready_to_ship',
  picked_up: 'shipped',
  in_hub: 'shipped',
  in_transit: 'shipped',
  out_for_delivery: 'shipped',
  delivered: 'delivered',
  cancelled: 'cancelled',
};

export interface PlannedStep {
  step: ShipmentStep;
  at: Date;
}

const HOUR_MS = 3_600_000;

/**
 * What the simulated carrier does with a package, decided when it receives it: a few hours
 * to its hub, a trip to the destination city (except within the same area) and, after the
 * zone's business days, out for delivery at 8:00 and delivered between 10:00 and 18:00.
 * The same package always gets the same plan, so it can be recalculated at any time.
 */
export function planItinerary(input: {
  dispatchedAt: Date;
  zone: ShippingZone;
  trackingNumber: string;
}): PlannedStep[] {
  const { dispatchedAt, zone, trackingNumber } = input;
  const days = businessDaysToCalendar(dispatchedAt, TRANSIT_BUSINESS_DAYS[zone]);
  const after = (hours: number) => new Date(dispatchedAt.getTime() + hours * HOUR_MS);
  const deliveryHour = 10 + (Number(trackingNumber.slice(-3)) % 480) / 60;
  return [
    { step: 'picked_up', at: dispatchedAt },
    { step: 'in_hub', at: after(3) },
    ...(zone === 'local' ? [] : [{ step: 'in_transit' as const, at: after(12) }]),
    { step: 'out_for_delivery', at: colombianTime(dispatchedAt, days, 8) },
    { step: 'delivered', at: colombianTime(dispatchedAt, days, deliveryHour) },
  ];
}

/** Whether the seller missed the deadline to hand the package over (or is missing it now). */
export function isLate(
  shipment: { status: string; handlingDeadline: Date; dispatchedAt: Date | null },
  now: Date,
): boolean {
  if (shipment.status === 'cancelled') return false;
  return (shipment.dispatchedAt ?? now) > shipment.handlingDeadline;
}
