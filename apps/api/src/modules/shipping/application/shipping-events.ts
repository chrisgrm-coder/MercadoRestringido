import type { ShipmentStatus, ShipmentStep } from '@mr/contracts';

/** A package moved one step (printed, picked up, …, delivered) or was cancelled. */
export const SHIPMENT_UPDATED = 'shipping.shipment_updated';

export interface ShipmentUpdatedPayload {
  shipmentId: string;
  packId: string;
  purchaseId: string;
  buyerId: string;
  sellerId: string;
  status: ShipmentStatus;
  step: ShipmentStep;
  /** When it happened (simulated time), not when it was noticed. */
  at: string;
  trackingNumber: string;
  estimatedDelivery: string;
  items: { orderId: string; title: string; quantity: number }[];
}
