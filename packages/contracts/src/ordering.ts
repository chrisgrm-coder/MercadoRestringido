import { z } from 'zod';
import { MoneySchema } from './common.js';
import { AddressInputSchema, AddressSchema } from './identity.js';
import { ShipmentSchema, ShippingDestinationSchema } from './shipping.js';

/**
 * - `cancelled`: never paid; its reservation ended.
 * - `pending_cancel`: a paid order was cancelled and its money is on the way back.
 * - `refunded`: a paid order was cancelled and the buyer got all of it back.
 */
export const OrderStatusSchema = z.enum([
  'pending_payment',
  'payment_rejected',
  'paid',
  'pending_cancel',
  'cancelled',
  'refunded',
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

/** Why each side may cancel a paid order before it ships. */
export const BUYER_CANCEL_REASONS = [
  'changed_mind',
  'wrong_item',
  'found_better',
  'late_dispatch',
  'other',
] as const;
export const SELLER_CANCEL_REASONS = [
  'no_stock',
  'damaged',
  'cannot_ship',
  'buyer_request',
  'other',
] as const;

/** The reason must be one of the caller's side: the API knows if they bought or sold it. */
export const CancelOrderSchema = z.object({
  reason: z.union([z.enum(BUYER_CANCEL_REASONS), z.enum(SELLER_CANCEL_REASONS)]),
});
export type CancelOrderInput = z.infer<typeof CancelOrderSchema>;
export type CancelReason = CancelOrderInput['reason'];

/** Who called off a paid order: `system` when the seller never dispatched it. */
export const CancelledBySchema = z.enum(['buyer', 'seller', 'system']);
export type CancelledBy = z.infer<typeof CancelledBySchema>;
export const CancellationReasonSchema = z.union([
  CancelOrderSchema.shape.reason,
  z.literal('not_dispatched'),
]);
export type CancellationReason = z.infer<typeof CancellationReasonSchema>;

/**
 * - `pending_payment`: placed, stock reserved until `expiresAt`, not paid yet.
 * - `payment_pending`: the PSP has not decided yet (`CONT`); the stock stays reserved, even
 *   past `expiresAt`, until the PSP's webhook settles the payment.
 * - `payment_rejected`: the last attempt was rejected; the stock stays reserved for a retry.
 * - `paid`: one payment settled every order.
 * - `expired`: not paid in time; the stock went back and its orders are cancelled.
 */
export const PurchaseStatusSchema = z.enum([
  'pending_payment',
  'payment_pending',
  'payment_rejected',
  'paid',
  'expired',
]);
export type PurchaseStatus = z.infer<typeof PurchaseStatusSchema>;

/** Price breakdown shown on the checkout page before placing the order. */
export const CheckoutQuoteQuerySchema = z.object({
  listingId: z.uuid(),
  /** Required when the listing has variations. */
  variationId: z.uuid().optional(),
  quantity: z.coerce.number().int().min(1).max(50).default(1),
});
export type CheckoutQuoteQuery = z.infer<typeof CheckoutQuoteQuerySchema>;

export const CheckoutQuoteSchema = z.object({
  listingId: z.string(),
  variationId: z.string().nullable(),
  /** "Color: Negro · Talla: 40"; null without variations. */
  variationLabel: z.string().nullable(),
  title: z.string(),
  pictureUrl: z.string().nullable(),
  quantity: z.number().int(),
  availableQuantity: z.number().int(),
  unitPrice: MoneySchema,
  subtotal: MoneySchema,
  shipping: MoneySchema,
  total: MoneySchema,
  shippingTo: ShippingDestinationSchema,
  estimatedDelivery: z.string(),
});
export type CheckoutQuoteDto = z.infer<typeof CheckoutQuoteSchema>;

/**
 * Place a purchase and reserve its stock: "Buy now" one listing (`from: 'listing'`) or
 * every available item of the cart (`from: 'cart'`). Ship to a saved address or to a new
 * one (saved on the way).
 */
export const PlacePurchaseSchema = z
  .object({
    from: z.enum(['listing', 'cart']),
    /** Required with `from: 'listing'`. */
    listing: z
      .object({
        listingId: z.uuid(),
        /** Required when the listing has variations. */
        variationId: z.uuid().optional(),
        quantity: z.number().int().min(1).max(50),
      })
      .optional(),
    addressId: z.uuid().optional(),
    newAddress: AddressInputSchema.optional(),
  })
  .refine((v) => (v.addressId === undefined) !== (v.newAddress === undefined), {
    message: 'Provide either addressId or newAddress',
    path: ['addressId'],
  })
  .refine((v) => (v.from === 'listing') === (v.listing !== undefined), {
    message: 'Send listing with from=listing, and only then',
    path: ['listing'],
  });
export type PlacePurchaseInput = z.infer<typeof PlacePurchaseSchema>;

/** The most installments a card payment can be split into. */
export const MAX_INSTALLMENTS = 12;

/**
 * Simulated card. The cardholder name picks the outcome (APRO approves, OTHE rejects…);
 * any 13–19 digit number works. Never send real card data: nothing here is a real PSP.
 */
export const PayPurchaseSchema = z.object({
  cardNumber: z
    .string()
    .transform((value) => value.replace(/\s+/g, ''))
    .pipe(z.string().regex(/^\d{13,19}$/, 'Enter a 13 to 19 digit card number')),
  holderName: z.string().trim().min(2, 'Enter the cardholder name').max(60),
  expiry: z
    .string()
    .trim()
    .regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Use MM/YY'),
  securityCode: z.string().regex(/^\d{3,4}$/, 'Enter 3 or 4 digits'),
  /** One of the purchase's `installmentOptions`. */
  installments: z.number().int().min(1).max(MAX_INSTALLMENTS).default(1),
});
export type PayPurchaseInput = z.infer<typeof PayPurchaseSchema>;

export const PaymentResultSchema = z.object({
  paymentId: z.string(),
  status: z.enum(['approved', 'pending', 'rejected']),
  statusDetail: z.string().nullable(),
  purchaseStatus: PurchaseStatusSchema,
});
export type PaymentResultDto = z.infer<typeof PaymentResultSchema>;

export const ShippingAddressSnapshotSchema = AddressSchema.omit({
  isDefaultShipping: true,
}).partial({
  id: true,
});

export const OrderSchema = z.object({
  id: z.string(),
  purchaseId: z.string(),
  packId: z.string(),
  status: OrderStatusSchema,
  listingId: z.string(),
  title: z.string(),
  variationLabel: z.string().nullable(),
  pictureUrl: z.string().nullable(),
  quantity: z.number().int(),
  unitPrice: MoneySchema,
  shipping: MoneySchema,
  total: MoneySchema,
  /** The marketplace's fee on this sale: only its seller sees it (null for the buyer). */
  saleFee: MoneySchema.nullable(),
  /** Free shipping is paid by the seller: their share, seen only by them (null for the buyer). */
  sellerShipping: MoneySchema.nullable(),
  shippingAddress: ShippingAddressSnapshotSchema,
  /** The package this order travels in, once paid; shared by the pack's orders. */
  shipment: ShipmentSchema.nullable(),
  buyer: z.object({ id: z.string(), nickname: z.string() }),
  seller: z.object({ id: z.string(), nickname: z.string() }),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  refundedAt: z.string().nullable(),
  /** Who called off the paid order, and why (null reason: cancelled before v0.5). */
  cancellation: z
    .object({
      by: CancelledBySchema,
      reason: CancellationReasonSchema.nullable(),
      at: z.string(),
    })
    .nullable(),
  history: z.array(
    z.object({ status: OrderStatusSchema, note: z.string().nullable(), at: z.string() }),
  ),
});
export type OrderDto = z.infer<typeof OrderSchema>;

/** Where an order is for its users: payment, package and cancellation combined. */
export const OrderFilterSchema = z.enum(['preparing', 'shipped', 'delivered', 'cancelled']);
export type OrderFilter = z.infer<typeof OrderFilterSchema>;

export const OrderListQuerySchema = z.object({
  role: z.enum(['buyer', 'seller']).default('buyer'),
  /** Without it, every order, the unpaid ones included. */
  status: OrderFilterSchema.optional(),
});
export type OrderListQuery = z.infer<typeof OrderListQuerySchema>;

export const OrderListSchema = z.object({
  items: z.array(OrderSchema.omit({ history: true, shippingAddress: true })),
});
export type OrderListDto = z.infer<typeof OrderListSchema>;

/** A purchase as its buyer sees it: one pack per seller, one order per item. */
export const PurchaseSchema = z.object({
  id: z.string(),
  status: PurchaseStatusSchema,
  source: z.enum(['buy_now', 'cart']),
  subtotal: MoneySchema,
  shipping: MoneySchema,
  total: MoneySchema,
  shippingAddress: ShippingAddressSnapshotSchema,
  /** Until when the stock is reserved (simulated clock). */
  expiresAt: z.string(),
  /**
   * How the buyer may split the card payment: always 1, plus interest-free counts when every
   * item is a Premium listing. `amount` is the largest installment, in whole pesos.
   */
  installmentOptions: z.array(z.object({ count: z.number().int(), amount: MoneySchema })),
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  packs: z.array(
    z.object({
      id: z.string(),
      seller: z.object({ id: z.string(), nickname: z.string() }),
      subtotal: MoneySchema,
      shipping: MoneySchema,
      total: MoneySchema,
      /** If it were paid right after it was placed. */
      estimatedDelivery: z.string(),
      orders: z.array(
        OrderSchema.pick({
          id: true,
          status: true,
          listingId: true,
          title: true,
          variationLabel: true,
          pictureUrl: true,
          quantity: true,
          unitPrice: true,
          shipping: true,
          total: true,
        }),
      ),
    }),
  ),
});
export type PurchaseDto = z.infer<typeof PurchaseSchema>;
