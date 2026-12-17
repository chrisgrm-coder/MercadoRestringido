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
  /** What was really charged: a resumed attempt keeps its original installments. */
  installments: number;
}

export interface RefundRequest {
  pspPaymentId: string;
  amount: Money;
  /** The PSP refunds once per key, whatever happens to the request. */
  idempotencyKey: string;
}

export interface PayoutRequest {
  amount: Money;
  externalReference: string;
  account: {
    bank: string;
    type: string;
    number: string;
    holderName: string;
    documentNumber: string;
  };
  /** The PSP pays once per key, whatever happens to the request. */
  idempotencyKey: string;
}

export interface PayoutResult {
  pspPayoutId: string;
  status: 'paid' | 'rejected';
  statusDetail: string;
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
  /** Gives `amount` back to the buyer's card; returns the PSP's refund id. */
  abstract refund(request: RefundRequest): Promise<{ pspRefundId: string }>;
  /** Sends money to a bank account. Throws while the PSP does not answer. */
  abstract payout(request: PayoutRequest): Promise<PayoutResult>;
  /** Every charge the PSP has for a purchase, whether its answer reached us or not. */
  abstract findPayments(externalReference: string): Promise<ChargeResult[]>;
  /** Null when the PSP does not know the payment. */
  abstract getPayment(pspPaymentId: string): Promise<PspPayment | null>;
}
