// Public API of the shipping module (zones, packages, simulated carrier). Other modules import
// only from this file.
export { ShippingModule } from './shipping.module.js';
export { type AddressSnapshot, ShipmentService } from './application/shipment.service.js';
export { SHIPMENT_UPDATED, type ShipmentUpdatedPayload } from './application/shipping-events.js';
export { ShippingQuoter } from './application/shipping-quoter.js';
