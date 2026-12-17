import { z } from 'zod';
import { MoneySchema } from './common.js';
import { ShippingDestinationSchema } from './shipping.js';

/** Most units of one item a cart (and an order) may hold. */
export const MAX_CART_ITEM_QUANTITY = 50;
/** Most different items in one cart. */
export const MAX_CART_ITEMS = 50;

export const AddCartItemSchema = z.object({
  listingId: z.uuid(),
  /** Required when the listing has variations. */
  variationId: z.uuid().optional(),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY).default(1),
});
export type AddCartItemInput = z.infer<typeof AddCartItemSchema>;

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
});
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemSchema>;

/**
 * - `available`: can be bought as it is.
 * - `insufficient_stock`: fewer units left than the cart holds (see `availableQuantity`).
 * - `unavailable`: paused, closed, sold out or deleted. Not counted in the totals.
 */
export const CartItemStatusSchema = z.enum(['available', 'insufficient_stock', 'unavailable']);
export type CartItemStatus = z.infer<typeof CartItemStatusSchema>;

export const CartItemSchema = z.object({
  id: z.string(),
  listingId: z.string(),
  variationId: z.string().nullable(),
  /** "Color: Negro · Talla: 40"; null without variations. */
  variationLabel: z.string().nullable(),
  title: z.string(),
  pictureUrl: z.string().nullable(),
  quantity: z.number().int(),
  availableQuantity: z.number().int(),
  status: CartItemStatusSchema,
  unitPrice: MoneySchema,
  /** The price when it was added, only when the price has changed since. */
  previousUnitPrice: MoneySchema.nullable(),
  subtotal: MoneySchema,
});
export type CartItemDto = z.infer<typeof CartItemSchema>;

/** The items of one seller: they ship together, so shipping is quoted per package. */
export const CartPackageSchema = z.object({
  seller: z.object({ id: z.string(), nickname: z.string() }),
  items: z.array(CartItemSchema),
  subtotal: MoneySchema,
  shipping: MoneySchema,
  total: MoneySchema,
  /** The package subtotal from which this seller's items ship for free. */
  freeShippingFrom: MoneySchema,
  /** What the package lacks for free shipping; null once it ships free or has nothing to ship. */
  missingForFreeShipping: MoneySchema.nullable(),
  /** Null when the package has nothing to ship. */
  estimatedDelivery: z.string().nullable(),
});
export type CartPackageDto = z.infer<typeof CartPackageSchema>;

export const CartSchema = z.object({
  packages: z.array(CartPackageSchema),
  /** Units that can be bought (unavailable items left out). */
  itemCount: z.number().int(),
  /** Null when nothing in the cart can be bought. */
  subtotal: MoneySchema.nullable(),
  shipping: MoneySchema.nullable(),
  total: MoneySchema.nullable(),
  /** What the shipping costs were calculated to. */
  shippingTo: ShippingDestinationSchema,
});
export type CartDto = z.infer<typeof CartSchema>;

/** For the header badge: every unit in the cart. */
export const CartCountSchema = z.object({ count: z.number().int() });
export type CartCountDto = z.infer<typeof CartCountSchema>;
