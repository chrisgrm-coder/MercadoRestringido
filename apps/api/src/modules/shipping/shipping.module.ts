import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { ShipmentNotifier } from './application/shipment-notifier.js';
import { ShipmentService } from './application/shipment.service.js';
import { ShippingQuoter } from './application/shipping-quoter.js';
import { ShipmentsController } from './http/shipments.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [ShipmentsController],
  providers: [ShipmentService, ShippingQuoter, ShipmentNotifier],
  exports: [ShipmentService, ShippingQuoter],
})
export class ShippingModule {}
