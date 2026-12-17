import { Module } from '@nestjs/common';
import { PaymentGateway } from './application/payment-gateway.js';
import { PaymentWebhookService } from './application/payment-webhook.service.js';
import { PaymentService } from './application/payment.service.js';
import { PayoutService } from './application/payout.service.js';
import { PaymentWebhooksController } from './http/payment-webhooks.controller.js';
import { FakePspGateway } from './infrastructure/fake-psp.gateway.js';

@Module({
  controllers: [PaymentWebhooksController],
  providers: [
    PaymentService,
    PayoutService,
    PaymentWebhookService,
    { provide: PaymentGateway, useClass: FakePspGateway },
  ],
  exports: [PaymentService, PayoutService],
})
export class PaymentsModule {}
