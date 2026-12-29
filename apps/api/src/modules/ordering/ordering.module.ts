import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { IdentityModule } from '../identity/index.js';
import { PaymentsModule } from '../payments/index.js';
import { ShippingModule } from '../shipping/index.js';
import { CartService } from './application/cart.service.js';
import { OrderPaidNotifier } from './application/order-paid-notifier.js';
import { PackReader } from './application/pack-reader.js';
import { OrderQueryService } from './application/order-query.service.js';
import { OrderCancellationService } from './application/order-cancellation.service.js';
import { PurchaseSettlementService } from './application/purchase-settlement.service.js';
import { PurchaseExpiryService } from './application/purchase-expiry.service.js';
import { PurchaseService } from './application/purchase.service.js';
import { CartController } from './http/cart.controller.js';
import { OrdersController } from './http/orders.controller.js';
import { PurchasesController } from './http/purchases.controller.js';

@Module({
  imports: [IdentityModule, CatalogModule, PaymentsModule, ShippingModule],
  controllers: [CartController, OrdersController, PurchasesController],
  providers: [
    OrderCancellationService,
    PurchaseSettlementService,
    CartService,
    PurchaseService,
    PurchaseExpiryService,
    OrderQueryService,
    OrderPaidNotifier,
    PackReader,
  ],
  exports: [PackReader],
})
export class OrderingModule {}
