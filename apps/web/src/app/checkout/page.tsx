import type { AddressListDto, CheckoutQuoteDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CheckoutFlow } from '@/components/checkout/checkout-flow';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiFetch, apiGet, getCurrentUser } from '@/lib/api';
import { checkoutHref } from '@/lib/checkout';

const t = getDictionary().checkout;

export const metadata: Metadata = { title: t.meta };

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ listing?: string; qty?: string; variation?: string }>;
}) {
  const { listing, qty, variation } = await searchParams;
  if (!listing) notFound();
  const quantity = Math.min(50, Math.max(1, Number(qty) || 1));
  const checkoutUrl = checkoutHref(listing, quantity, variation);

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(checkoutUrl)}`);

  const [quote, addresses] = await Promise.all([
    apiFetch<CheckoutQuoteDto>(
      `/api/v1/checkout/quote?${new URLSearchParams({
        listingId: listing,
        quantity: String(quantity),
        ...(variation ? { variationId: variation } : {}),
      })}`,
    ),
    apiGet<AddressListDto>('/api/v1/me/addresses'),
  ]);

  if (!quote.ok) {
    if (quote.status === 404 || quote.status === 422) notFound();
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Alert variant="error">{t.unavailable}</Alert>
        <Link href="/" className="text-primary hover:underline">
          {t.keepBrowsing}
        </Link>
      </div>
    );
  }

  return (
    <CheckoutFlow
      quote={quote.data}
      email={user.email}
      emailVerified={user.emailVerified}
      addresses={addresses?.items ?? []}
      checkoutUrl={checkoutUrl}
    />
  );
}
