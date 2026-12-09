import type { ListingDetailDto, ListingQuestionsDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductMain } from '@/components/catalog/product-main';
import { ListingQuestions } from '@/components/questions/listing-questions';
import { fill, getDictionary, plural } from '@/i18n';
import { apiFetch, apiGet, getCurrentUser } from '@/lib/api';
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

function PriceInfo({ listing }: { listing: ListingDetailDto }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {listing.condition === 'new' ? t.conditionNew : t.conditionUsed}
        {listing.soldQuantity > 0 && ` · ${plural(listing.soldQuantity, t.soldOne, t.soldOther)}`}
      </p>
      <h1 className="text-2xl font-semibold leading-tight">{listing.title}</h1>
      <div>
        {listing.originalPrice && (
          <p className="text-muted-foreground" data-testid="listing-original-price">
            <span className="sr-only">{t.previousPrice} </span>
            <s>{formatMoney(listing.originalPrice)}</s>
          </p>
        )}
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-3xl font-light" data-testid="listing-price">
            {formatMoney(listing.price)}
          </span>
          {listing.discountPercent !== null && (
            <span className="text-lg text-success">
              {fill(t.discountOff, { percent: listing.discountPercent })}
            </span>
          )}
        </p>
        {listing.installments && (
          <p className="text-sm" data-testid="listing-installments">
            {fill(t.installments, {
              count: listing.installments.count,
              amount: formatMoney(listing.installments.amount),
            })}
            <span className="block text-xs text-muted-foreground">{t.installmentsNote}</span>
          </p>
        )}
      </div>
      {listing.freeShipping && <p className="font-medium text-success">{t.freeShipping}</p>}
    </div>
  );
}

export default async function ListingPage({ params }: { params: Params }) {
  const listing = await loadListing((await params).id);
  const [questions, user] = await Promise.all([
    apiGet<ListingQuestionsDto>(`/api/v1/listings/${listing.id}/questions`),
    getCurrentUser(),
  ]);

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

      {/* minmax(0,1fr): the picture column may always shrink (KI-002). */}
      <div
        className="grid gap-6 rounded-xl bg-card p-6 shadow-sm lg:grid-cols-[minmax(0,1fr)_340px]"
        data-testid="product-card"
      >
        <ProductMain
          listing={listing}
          info={<PriceInfo listing={listing} />}
          aside={
            <div className="rounded-lg border p-4 text-sm">
              <p className="text-muted-foreground">{t.soldBy}</p>
              <p className="font-medium" data-testid="seller-nickname">
                {listing.seller.nickname}
              </p>
            </div>
          }
        />

        {listing.attributes.length > 0 && (
          <section className="space-y-3 border-t pt-6 lg:col-span-2" aria-labelledby="specs">
            <h2 id="specs" className="text-xl font-medium">
              {t.specs}
            </h2>
            <table className="w-full max-w-xl overflow-hidden rounded-lg text-sm">
              <tbody>
                {listing.attributes.map((attribute) => (
                  <tr key={attribute.id} className="odd:bg-muted">
                    <th scope="row" className="w-2/5 px-4 py-2 text-left font-medium">
                      {attribute.name}
                    </th>
                    <td className="px-4 py-2">{attribute.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="space-y-2 border-t pt-6 lg:col-span-2" aria-labelledby="description">
          <h2 id="description" className="text-xl font-medium">
            {t.description}
          </h2>
          <p className="whitespace-pre-line text-muted-foreground">{listing.description}</p>
        </section>

        <ListingQuestions
          listingId={listing.id}
          questions={questions}
          isOwner={user?.id === listing.seller.id}
        />
      </div>
    </div>
  );
}
