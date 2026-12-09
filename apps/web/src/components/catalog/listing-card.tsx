import type { ListingSummaryDto } from '@mr/contracts';
import Link from 'next/link';
import { fill, getDictionary } from '@/i18n';
import { formatMoney } from '@/lib/format';

const t = getDictionary().listing;

export function ListingCard({ listing }: { listing: ListingSummaryDto }) {
  return (
    <Link
      href={`/listing/${listing.id}`}
      className="group flex flex-col overflow-hidden rounded-xl bg-card shadow-sm transition-shadow hover:shadow-md"
      data-testid="listing-card"
    >
      <div className="aspect-square bg-muted">
        {listing.pictureUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- local SVG files, no optimisation needed
          <img
            src={listing.pictureUrl}
            alt=""
            className="size-full object-cover transition-transform group-hover:scale-[1.02]"
            loading="lazy"
          />
        )}
      </div>
      <div className="space-y-1 border-t p-3">
        {listing.originalPrice && (
          <p className="text-xs text-muted-foreground">
            <span className="sr-only">{t.previousPrice} </span>
            <s>{formatMoney(listing.originalPrice)}</s>
          </p>
        )}
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xl font-medium">{formatMoney(listing.price)}</span>
          {listing.discountPercent !== null && (
            <span className="text-sm text-success">
              {fill(t.discountOff, { percent: listing.discountPercent })}
            </span>
          )}
        </p>
        {listing.freeShipping && (
          <p className="text-sm font-medium text-success">{t.freeShipping}</p>
        )}
        <p className="line-clamp-2 text-sm text-muted-foreground group-hover:text-foreground">
          {listing.title}
        </p>
        {listing.condition === 'used' && (
          <p className="text-xs text-muted-foreground">{t.conditionUsed}</p>
        )}
      </div>
    </Link>
  );
}

/** A small card for side panels and carousels: picture, price and title. */
export function ListingMiniCard({
  listing,
  onNavigate,
}: {
  listing: ListingSummaryDto;
  /** Called when the card is followed, e.g. to close the panel it sits in. */
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={`/listing/${listing.id}`}
      onClick={onNavigate}
      className="group flex w-36 shrink-0 snap-start flex-col overflow-hidden rounded-lg border bg-card hover:shadow-md"
      data-testid="mini-listing-card"
    >
      <div className="aspect-square bg-muted">
        {listing.pictureUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- local SVG files, no optimisation needed
          <img src={listing.pictureUrl} alt="" className="size-full object-cover" loading="lazy" />
        )}
      </div>
      <div className="space-y-0.5 border-t p-2">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-medium">{formatMoney(listing.price)}</span>
          {listing.discountPercent !== null && (
            <span className="text-xs text-success">
              {fill(t.discountOff, { percent: listing.discountPercent })}
            </span>
          )}
        </p>
        {listing.freeShipping && (
          <p className="text-xs font-medium text-success">{t.freeShipping}</p>
        )}
        <p className="line-clamp-2 text-xs text-muted-foreground group-hover:text-foreground">
          {listing.title}
        </p>
      </div>
    </Link>
  );
}

export function ListingGrid({ listings }: { listings: ListingSummaryDto[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {listings.map((listing) => (
        <ListingCard key={listing.id} listing={listing} />
      ))}
    </div>
  );
}
