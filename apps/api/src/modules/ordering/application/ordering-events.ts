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
}

/** The seller cancelled a paid order and the buyer got all of it back (same amounts). */
export const ORDER_REFUNDED = 'ordering.order_refunded';

export type OrderRefundedPayload = OrderPaidPayload;

/** A purchase was paid: one payment settled all its orders (the buyer's receipt). */
export const PURCHASE_PAID = 'ordering.purchase_paid';

export interface PurchasePaidPayload {
  purchaseId: string;
  buyerId: string;
  total: { amount: string; currency: string };
  items: { orderId: string; sellerId: string; title: string; quantity: number }[];
}
