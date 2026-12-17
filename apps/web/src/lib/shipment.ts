import type { ShipmentDto, ShippingDestinationDto } from '@mr/contracts';
import { fill, getDictionary } from '@/i18n';
import { formatWeekday } from '@/lib/format';

const t = getDictionary().shipment;

/** "Llega el jueves, 17 de diciembre", "Entregada el…" or why it has not left yet. */
export function shipmentHeadline(shipment: ShipmentDto, role: 'buyer' | 'seller'): string {
  if (shipment.status === 'delivered') {
    return fill(t.deliveredOn, { day: formatWeekday(shipment.deliveredAt!) });
  }
  if (role === 'seller' && !shipment.dispatchedAt) {
    return fill(shipment.late ? t.lateSince : t.dispatchBefore, {
      day: formatWeekday(shipment.handlingDeadline),
    });
  }
  return fill(t.arrives, { day: formatWeekday(shipment.estimatedDelivery) });
}

/** "Envío a Antioquia", or "Envío estimado a Bogotá D.C." before knowing the address. */
export function shippingLabel(to: ShippingDestinationDto): string {
  return fill(to.estimated ? t.costEstimated : t.costTo, { state: to.state });
}
