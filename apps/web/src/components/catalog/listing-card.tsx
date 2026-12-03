import type { ListingSummaryDto } from '@mr/contracts';
import Link from 'next/link';
import { getDictionary } from '@/i18n';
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
        <p className="text-xl font-medium">{formatMoney(listing.price)}</p>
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

export function ListingGrid({ listings }: { listings: ListingSummaryDto[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {listings.map((listing) => (
        <ListingCard key={listing.id} listing={listing} />
      ))}
    </div>
  );
}
