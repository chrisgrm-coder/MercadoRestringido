import type { CancelledBy } from '@mr/contracts';

export interface MoneyPayload {
  amount: string;
  currency: string;
}

/** One order of a purchase was paid (one per order: the seller's sale). */
export const ORDER_PAID = 'ordering.order_paid';

export interface OrderPaidPayload {
  orderId: string;
  purchaseId: string;
  buyerId: string;
  sellerId: string;
  /** What was bought, variation included, e.g. "Tenis (Color: Negro · Talla: 40)". */
  title: string;
  quantity: number;
  /** What the buyer paid for this order: subtotal + shipping. */
  total: MoneyPayload;
  /** Items only (unit price × quantity). */
  subtotal: MoneyPayload;
  shipping: MoneyPayload;
  /** The marketplace's fee, fixed when the order was placed. */
  saleFee: MoneyPayload;
  /** What the seller pays for shipping that is free for the buyer. */
  sellerShipping: MoneyPayload;
}

/** A paid order was called off before shipping; its money is about to go back. */
export const ORDER_CANCELLED = 'ordering.order_cancelled';

/** The buyer got all of a cancelled order back (same amounts as when it was paid). */
export const ORDER_REFUNDED = 'ordering.order_refunded';

export interface OrderCancelledPayload extends OrderPaidPayload {
  cancelledBy: CancelledBy;
}

export type OrderRefundedPayload = OrderCancelledPayload;

/** A purchase was paid: one payment settled all its orders (the buyer's receipt). */
export const PURCHASE_PAID = 'ordering.purchase_paid';

export interface PurchasePaidPayload {
  purchaseId: string;
  buyerId: string;
  total: { amount: string; currency: string };
  items: { orderId: string; sellerId: string; title: string; quantity: number }[];
}
