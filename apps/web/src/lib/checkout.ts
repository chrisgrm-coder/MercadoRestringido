import type {
  CartDto,
  CheckoutQuoteDto,
  MoneyDto,
  PurchaseDto,
  ShippingDestinationDto,
} from '@mr/contracts';

/** The checkout URL for buying a listing (and the chosen variation, if it has them). */
export function checkoutHref(listingId: string, quantity: number, variationId?: string): string {
  const query = new URLSearchParams({ listing: listingId, qty: String(quantity) });
  if (variationId) query.set('variation', variationId);
  return `/checkout?${query}`;
}

export const CART_CHECKOUT_HREF = '/checkout?from=cart';

/** What the checkout places: "Buy now" one listing, or the whole cart. */
export type Placement =
  | { from: 'listing'; listing: { listingId: string; variationId?: string; quantity: number } }
  | { from: 'cart' };

/** What the checkout summary shows, whatever it comes from. */
export interface CheckoutSummary {
  packs: {
    key: string;
    /** Seller nickname; null for "Buy now", where the product page already said it. */
    seller: string | null;
    /** End of the day it should arrive. */
    estimatedDelivery: string | null;
    items: {
      key: string;
      title: string;
      variationLabel: string | null;
      pictureUrl: string | null;
      quantity: number;
    }[];
  }[];
  itemCount: number;
  subtotal: MoneyDto;
  shipping: MoneyDto;
  total: MoneyDto;
  shippingTo: ShippingDestinationDto;
}

export function summaryFromQuote(quote: CheckoutQuoteDto): CheckoutSummary {
  return {
    packs: [
      {
        key: 'listing',
        seller: null,
        estimatedDelivery: quote.estimatedDelivery,
        items: [
          {
            key: quote.listingId,
            title: quote.title,
            variationLabel: quote.variationLabel,
            pictureUrl: quote.pictureUrl,
            quantity: quote.quantity,
          },
        ],
      },
    ],
    itemCount: quote.quantity,
    subtotal: quote.subtotal,
    shipping: quote.shipping,
    total: quote.total,
    shippingTo: quote.shippingTo,
  };
}

/** The cart as the checkout will buy it: unavailable items stay behind. Null if nothing to buy. */
export function summaryFromCart(cart: CartDto): CheckoutSummary | null {
  if (!cart.subtotal || !cart.shipping || !cart.total) return null;
  const packs = cart.packages
    .map((pkg) => ({
      key: pkg.seller.id,
      seller: pkg.seller.nickname,
      estimatedDelivery: pkg.estimatedDelivery,
      items: pkg.items
        .filter((item) => item.status !== 'unavailable')
        .map((item) => ({
          key: item.id,
          title: item.title,
          variationLabel: item.variationLabel,
          pictureUrl: item.pictureUrl,
          quantity: item.quantity,
        })),
    }))
    .filter((pkg) => pkg.items.length > 0);
  return {
    packs,
    itemCount: cart.itemCount,
    subtotal: cart.subtotal,
    shipping: cart.shipping,
    total: cart.total,
    shippingTo: cart.shippingTo,
  };
}

/** The placed purchase: its prices are the ones that will be charged. */
export function summaryFromPurchase(purchase: PurchaseDto, withSellers: boolean): CheckoutSummary {
  return {
    packs: purchase.packs.map((pack) => ({
      key: pack.id,
      seller: withSellers ? pack.seller.nickname : null,
      estimatedDelivery: pack.estimatedDelivery,
      items: pack.orders.map((order) => ({
        key: order.id,
        title: order.title,
        variationLabel: order.variationLabel,
        pictureUrl: order.pictureUrl,
        quantity: order.quantity,
      })),
    })),
    itemCount: purchase.packs.flatMap((p) => p.orders).reduce((n, o) => n + o.quantity, 0),
    subtotal: purchase.subtotal,
    shipping: purchase.shipping,
    total: purchase.total,
    shippingTo: { state: purchase.shippingAddress.state, estimated: false },
  };
}

/** Where a paid purchase lands: its only order, or "Mis compras" when it has several. */
export function paidHref(purchase: PurchaseDto): string {
  const orders = purchase.packs.flatMap((pack) => pack.orders);
  return orders.length === 1
    ? `/account/purchases/${orders[0]!.id}?paid=1`
    : '/account/purchases?paid=1';
}
