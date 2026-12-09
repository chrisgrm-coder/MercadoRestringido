/**
 * A pending payment was settled by the PSP (announced by its webhook). Ordering applies it to
 * the purchase. Emitted once per payment, in the transaction that records the new status.
 */
export const PAYMENT_UPDATED = 'payments.payment_updated';

export interface PaymentUpdatedPayload {
  paymentId: string;
  purchaseId: string;
  payerId: string;
  status: 'approved' | 'rejected';
  statusDetail: string;
}
