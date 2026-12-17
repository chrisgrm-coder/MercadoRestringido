import { z } from 'zod';

/**
 * - `handling`: paid; the seller has to print the label.
 * - `ready_to_ship`: label printed; the seller has to hand the package over.
 * - `shipped`: the (simulated) carrier has it.
 * - `delivered`: the end.
 * - `cancelled`: every sale in it was cancelled before it shipped.
 */
export const ShipmentStatusSchema = z.enum([
  'handling',
  'ready_to_ship',
  'shipped',
  'delivered',
  'cancelled',
]);
export type ShipmentStatus = z.infer<typeof ShipmentStatusSchema>;

/** The finer step within a status, as the tracking shows it. */
export const ShipmentStepSchema = z.enum([
  'ready_to_print',
  'label_printed',
  'picked_up',
  'in_hub',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'cancelled',
]);
export type ShipmentStep = z.infer<typeof ShipmentStepSchema>;

/** One package: everything a buyer bought from one seller in one purchase. */
export const ShipmentSchema = z.object({
  id: z.string(),
  packId: z.string(),
  status: ShipmentStatusSchema,
  step: ShipmentStepSchema,
  trackingNumber: z.string(),
  /** Last moment for the seller to hand the package over without being late. */
  handlingDeadline: z.string(),
  /** Not handed over by `handlingDeadline`. */
  late: z.boolean(),
  /** End of the day the package should arrive; recalculated when it is handed over. */
  estimatedDelivery: z.string(),
  dispatchedAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  items: z.array(z.object({ orderId: z.string(), title: z.string(), quantity: z.number().int() })),
  /** The tracking, oldest first. */
  events: z.array(z.object({ step: ShipmentStepSchema, at: z.string() })),
});
export type ShipmentDto = z.infer<typeof ShipmentSchema>;

/** Where a shipping cost was calculated to. */
export const ShippingDestinationSchema = z.object({
  /** Department, e.g. "Antioquia". */
  state: z.string(),
  /** True while the buyer has no saved address: the cost is calculated to the capital. */
  estimated: z.boolean(),
});
export type ShippingDestinationDto = z.infer<typeof ShippingDestinationSchema>;
