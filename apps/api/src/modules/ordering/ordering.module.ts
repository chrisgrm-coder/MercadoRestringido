import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { IdentityModule } from '../identity/index.js';
import { PaymentsModule } from '../payments/index.js';
import { CartService } from './application/cart.service.js';
import { CheckoutService } from './application/checkout.service.js';
import { OrderPaidNotifier } from './application/order-paid-notifier.js';
import { OrderQueryService } from './application/order-query.service.js';
import { CartController } from './http/cart.controller.js';
import { OrdersController } from './http/orders.controller.js';

@Module({
  imports: [IdentityModule, CatalogModule, PaymentsModule],
  controllers: [CartController, OrdersController],
  providers: [CartService, CheckoutService, OrderQueryService, OrderPaidNotifier],
})
export class OrderingModule {}
