import { Injectable } from '@nestjs/common';
import { PaymentGateway, type PayoutRequest, type PayoutResult } from './payment-gateway.js';

/** Sends sellers their money through the PSP. Who may withdraw, and how much, is the wallet's. */
@Injectable()
export class PayoutService {
  constructor(private readonly gateway: PaymentGateway) {}

  send(request: PayoutRequest): Promise<PayoutResult> {
    return this.gateway.payout(request);
  }
}
