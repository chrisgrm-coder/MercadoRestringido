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
  total: { amount: string; currency: string };
}

/** A purchase was paid: one payment settled all its orders (the buyer's receipt). */
export const PURCHASE_PAID = 'ordering.purchase_paid';

export interface PurchasePaidPayload {
  purchaseId: string;
  buyerId: string;
  total: { amount: string; currency: string };
  items: { orderId: string; sellerId: string; title: string; quantity: number }[];
}
