import type { AddressListDto, CartDto, CheckoutQuoteDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CheckoutFlow } from '@/components/checkout/checkout-flow';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiFetch, apiGet, getCurrentUser } from '@/lib/api';
import {
  CART_CHECKOUT_HREF,
  type CheckoutSummary,
  checkoutHref,
  type Placement,
  summaryFromCart,
  summaryFromQuote,
} from '@/lib/checkout';

const t = getDictionary().checkout;

export const metadata: Metadata = { title: t.meta };

/** Checkout for "Buy now" (`?listing=…&qty=…`) or for the whole cart (`?from=cart`). */
export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; listing?: string; qty?: string; variation?: string }>;
}) {
  const { from, listing, qty, variation } = await searchParams;
  const fromCart = from === 'cart';
  if (!fromCart && !listing) notFound();
  const quantity = Math.min(50, Math.max(1, Number(qty) || 1));
  const checkoutUrl = fromCart ? CART_CHECKOUT_HREF : checkoutHref(listing!, quantity, variation);

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(checkoutUrl)}`);

  let summary: CheckoutSummary | null;
  let placement: Placement;
  if (fromCart) {
    const cart = await apiGet<CartDto>('/api/v1/cart');
    // Short stock is fixed in the cart first.
    if (cart?.packages.some((p) => p.items.some((i) => i.status === 'insufficient_stock'))) {
      redirect('/cart');
    }
    summary = cart ? summaryFromCart(cart) : null;
    placement = { from: 'cart' };
    if (!summary) return <Unavailable message={t.emptyCart} href="/cart" link={t.backToCart} />;
  } else {
    const quote = await apiFetch<CheckoutQuoteDto>(
      `/api/v1/checkout/quote?${new URLSearchParams({
        listingId: listing!,
        quantity: String(quantity),
        ...(variation ? { variationId: variation } : {}),
      })}`,
    );
    if (!quote.ok) {
      if (quote.status === 404 || quote.status === 422) notFound();
      return <Unavailable message={t.unavailable} href="/" link={t.keepBrowsing} />;
    }
    summary = summaryFromQuote(quote.data);
    placement = {
      from: 'listing',
      listing: {
        listingId: quote.data.listingId,
        ...(quote.data.variationId ? { variationId: quote.data.variationId } : {}),
        quantity,
      },
    };
  }

  const addresses = await apiGet<AddressListDto>('/api/v1/me/addresses');
  return (
    <CheckoutFlow
      summary={summary}
      placement={placement}
      email={user.email}
      emailVerified={user.emailVerified}
      addresses={addresses?.items ?? []}
      checkoutUrl={checkoutUrl}
    />
  );
}

function Unavailable({ message, href, link }: { message: string; href: string; link: string }) {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Alert variant="error">{message}</Alert>
      <Link href={href} className="text-primary hover:underline">
        {link}
      </Link>
    </div>
  );
}
