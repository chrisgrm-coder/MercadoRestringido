import type { Money } from '@mr/money';

export interface CardDetails {
  number: string;
  holderName: string;
  expiry: string;
  securityCode: string;
}

export interface ChargeRequest {
  amount: Money;
  externalReference: string;
  description: string;
  card: CardDetails;
  idempotencyKey: string;
}

export interface ChargeResult {
  pspPaymentId: string;
  status: 'approved' | 'pending' | 'rejected';
  statusDetail: string;
  cardLastFour: string;
}

/**
 * Outgoing port to a payment service provider. The only adapter talks to apps/fake-psp;
 * card details pass straight through and are never stored (only the last four digits).
 */
export abstract class PaymentGateway {
  abstract charge(request: ChargeRequest): Promise<ChargeResult>;
}
