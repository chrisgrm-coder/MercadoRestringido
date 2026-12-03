import { Module } from '@nestjs/common';
import { PaymentGateway } from './application/payment-gateway.js';
import { PaymentService } from './application/payment.service.js';
import { FakePspGateway } from './infrastructure/fake-psp.gateway.js';

@Module({
  providers: [PaymentService, { provide: PaymentGateway, useClass: FakePspGateway }],
  exports: [PaymentService],
})
export class PaymentsModule {}
