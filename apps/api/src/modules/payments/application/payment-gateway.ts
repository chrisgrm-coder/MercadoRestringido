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
  installments: number;
  idempotencyKey: string;
}

export type PspPaymentStatus = 'approved' | 'pending' | 'rejected';

export interface ChargeResult {
  pspPaymentId: string;
  status: PspPaymentStatus;
  statusDetail: string;
  cardLastFour: string;
}

/** What the PSP says about a payment now: the truth after a webhook. */
export interface PspPayment {
  pspPaymentId: string;
  status: PspPaymentStatus;
  statusDetail: string;
  externalReference: string;
}

/**
 * Outgoing port to a payment service provider. The only adapter talks to apps/fake-psp;
 * card details pass straight through and are never stored (only the last four digits).
 */
export abstract class PaymentGateway {
  abstract charge(request: ChargeRequest): Promise<ChargeResult>;
  /** Null when the PSP does not know the payment. */
  abstract getPayment(pspPaymentId: string): Promise<PspPayment | null>;
}
