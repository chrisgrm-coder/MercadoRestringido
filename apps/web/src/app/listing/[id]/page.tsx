import type { ListingDetailDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BuyBox } from '@/components/catalog/buy-box';
import { Gallery } from '@/components/catalog/gallery';
import { Badge } from '@/components/ui/badge';
import { getDictionary, plural } from '@/i18n';
import { apiFetch } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export const dynamic = 'force-dynamic';

type Params = Promise<{ id: string }>;

const t = getDictionary().listing;

async function loadListing(id: string): Promise<ListingDetailDto> {
  const result = await apiFetch<ListingDetailDto>(`/api/v1/listings/${encodeURIComponent(id)}`);
  if (!result.ok) {
    if (result.status === 404) notFound();
    throw new Error(`Listing request failed with ${result.status}`);
  }
  return result.data;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const result = await apiFetch<ListingDetailDto>(
    `/api/v1/listings/${encodeURIComponent((await params).id)}`,
  );
  return { title: result.ok ? result.data.title : t.metaFallback };
}

export default async function ListingPage({ params }: { params: Params }) {
  const listing = await loadListing((await params).id);
  const available = listing.status === 'active' && listing.availableQuantity > 0;

  return (
    <div className="space-y-4">
      <nav aria-label={t.breadcrumb} className="text-sm text-muted-foreground">
        {listing.categoryPath.map((category, index) => (
          <span key={category.id}>
            {index > 0 && ' › '}
            <Link href={`/search?category=${category.id}`} className="hover:underline">
              {category.name}
            </Link>
          </span>
        ))}
      </nav>

      <div className="grid gap-6 rounded-xl bg-card p-6 shadow-sm lg:grid-cols-[1fr_340px]">
        <Gallery pictures={listing.pictures} title={listing.title} />

        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {listing.condition === 'new' ? t.conditionNew : t.conditionUsed}
              {listing.soldQuantity > 0 &&
                ` · ${plural(listing.soldQuantity, t.soldOne, t.soldOther)}`}
            </p>
            <h1 className="text-2xl font-semibold leading-tight">{listing.title}</h1>
            <p className="text-3xl font-light" data-testid="listing-price">
              {formatMoney(listing.price)}
            </p>
          </div>

          {available ? (
            <BuyBox listingId={listing.id} availableQuantity={listing.availableQuantity} />
          ) : (
            <Badge variant="danger">{t.notAvailable}</Badge>
          )}

          <div className="rounded-lg border p-4 text-sm">
            <p className="text-muted-foreground">{t.soldBy}</p>
            <p className="font-medium" data-testid="seller-nickname">
              {listing.seller.nickname}
            </p>
          </div>
        </div>

        <section className="space-y-2 border-t pt-6 lg:col-span-2" aria-labelledby="description">
          <h2 id="description" className="text-xl font-medium">
            {t.description}
          </h2>
          <p className="whitespace-pre-line text-muted-foreground">{listing.description}</p>
        </section>
      </div>
    </div>
  );
}
