'use client';

import type { CartDto, ListingRecommendationsDto, ListingSummaryDto } from '@mr/contracts';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FreeShippingProgress } from '@/components/cart/free-shipping-progress';
import { ListingMiniCard } from '@/components/catalog/listing-card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { fill, getDictionary, plural } from '@/i18n';
import { getJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

const t = getDictionary().cart.added;

/**
 * Opens after "Agregar al carrito": what was added and how many are in the cart now (so a
 * second click is visibly a second unit), how far that seller's package is from free shipping,
 * and more of the seller's listings and related ones. Recommendations only link to their
 * product page; adding is decided there.
 */
export function AddedToCartSheet({
  open,
  onClose,
  cart,
  listingId,
  variationId,
}: {
  open: boolean;
  onClose: () => void;
  /** The cart as the add call returned it. */
  cart: CartDto | null;
  listingId: string;
  variationId?: string | undefined;
}) {
  const recommendations = useRecommendations(listingId, open);
  const pkg = cart?.packages.find((p) =>
    p.items.some((i) => i.listingId === listingId && i.variationId === (variationId ?? null)),
  );
  const item = pkg?.items.find(
    (i) => i.listingId === listingId && i.variationId === (variationId ?? null),
  );

  return (
    <Sheet
      open={open && Boolean(item)}
      onClose={onClose}
      closeLabel={t.close}
      title={
        <>
          <CheckCircle2 className="size-5 text-success" aria-hidden /> {t.title}
        </>
      }
      footer={
        <>
          <Link href="/cart" className={cn(buttonVariants({ size: 'lg' }), 'w-full')}>
            {t.goToCart}
          </Link>
          <Button size="lg" variant="outline" className="w-full" onClick={onClose}>
            {t.keepShopping}
          </Button>
        </>
      }
      data-testid="added-to-cart"
    >
      {item && pkg && (
        <>
          <div className="flex gap-3">
            <div className="size-16 shrink-0 overflow-hidden rounded-md bg-muted">
              {item.pictureUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- local SVG files
                <img src={item.pictureUrl} alt="" className="size-full object-cover" />
              )}
            </div>
            <div className="min-w-0 space-y-0.5 text-sm">
              <p className="line-clamp-2 font-medium">{item.title}</p>
              {item.variationLabel && (
                <p className="text-muted-foreground">{item.variationLabel}</p>
              )}
              <p>{formatMoney(item.unitPrice)}</p>
              <p className="text-muted-foreground" data-testid="added-quantity">
                {plural(item.quantity, t.inCartOne, t.inCartOther)}
              </p>
            </div>
          </div>

          <FreeShippingProgress pkg={pkg} />

          <Recommendations
            title={fill(t.moreFromSeller, { seller: pkg.seller.nickname })}
            listings={recommendations?.fromSeller}
            onNavigate={onClose}
            testId="more-from-seller"
          />
          <Recommendations
            title={t.related}
            listings={recommendations?.related}
            onNavigate={onClose}
            testId="related-listings"
          />
        </>
      )}
    </Sheet>
  );
}

/** Loaded once per listing, the first time the panel opens; null until then. */
function useRecommendations(listingId: string, open: boolean) {
  const [loaded, setLoaded] = useState<{ id: string; data: ListingRecommendationsDto } | null>(
    null,
  );
  const needed = open && loaded?.id !== listingId;

  useEffect(() => {
    if (!needed) return;
    let cancelled = false;
    getJson<ListingRecommendationsDto>(`/api/v1/listings/${listingId}/recommendations`)
      .then((data) => {
        if (!cancelled) setLoaded({ id: listingId, data });
      })
      // Recommendations are a bonus: without them the panel still does its job.
      .catch(() => {
        if (!cancelled) setLoaded({ id: listingId, data: { fromSeller: [], related: [] } });
      });
    return () => {
      cancelled = true;
    };
  }, [needed, listingId]);

  return loaded?.id === listingId ? loaded.data : null;
}

function Recommendations({
  title,
  listings,
  onNavigate,
  testId,
}: {
  title: string;
  /** Undefined while loading. */
  listings: ListingSummaryDto[] | undefined;
  onNavigate: () => void;
  testId: string;
}) {
  if (listings?.length === 0) return null;
  return (
    <section className="space-y-2" aria-label={title} data-testid={testId}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {listings ? (
        <div className="-mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-2">
          {listings.map((listing) => (
            <ListingMiniCard key={listing.id} listing={listing} onNavigate={onNavigate} />
          ))}
        </div>
      ) : (
        <div className="flex gap-3" role="status" aria-label={t.loading}>
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-52 w-36 shrink-0 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}
    </section>
  );
}
