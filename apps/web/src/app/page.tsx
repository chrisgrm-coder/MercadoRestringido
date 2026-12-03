import type { CategoryTreeDto, ListingPageDto } from '@mr/contracts';
import Link from 'next/link';
import { ListingGrid } from '@/components/catalog/listing-card';
import { Alert } from '@/components/ui/alert';
import { apiGet } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [popular, newest, categories] = await Promise.all([
    apiGet<ListingPageDto>('/api/v1/listings?sort=relevance&limit=8'),
    apiGet<ListingPageDto>('/api/v1/listings?sort=newest&limit=8'),
    apiGet<CategoryTreeDto>('/api/v1/categories'),
  ]);

  return (
    <div className="space-y-10">
      <section className="rounded-xl bg-gradient-to-r from-primary to-primary/80 px-8 py-10 text-primary-foreground shadow-sm">
        <h1 className="text-3xl font-semibold tracking-tight">
          Find it, buy it, it&apos;s simulated
        </h1>
        <p className="mt-2 max-w-2xl text-primary-foreground/85">
          Browse the demo catalog and check out with a test card. No real money, parcels or emails
          ever leave this machine.
        </p>
      </section>

      {!popular && (
        <Alert variant="error">
          The catalog is unavailable. Is the API running? Start everything with{' '}
          <code>pnpm dev</code>.
        </Alert>
      )}

      {categories && categories.items.length > 0 && (
        <section aria-labelledby="categories-heading" className="space-y-3">
          <h2 id="categories-heading" className="text-xl font-medium">
            Categories
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {categories.items.map((category) => (
              <Link
                key={category.id}
                href={`/search?category=${category.id}`}
                className="rounded-xl bg-card p-4 shadow-sm hover:shadow-md"
              >
                <p className="font-medium">{category.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {category.children?.map((child) => child.name).join(' · ')}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {popular && popular.items.length > 0 && (
        <section aria-labelledby="popular-heading" className="space-y-3">
          <h2 id="popular-heading" className="text-xl font-medium">
            Popular right now
          </h2>
          <ListingGrid listings={popular.items} />
        </section>
      )}

      {newest && newest.items.length > 0 && (
        <section aria-labelledby="newest-heading" className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 id="newest-heading" className="text-xl font-medium">
              Just listed
            </h2>
            <Link href="/search?sort=newest" className="text-sm text-primary hover:underline">
              See all
            </Link>
          </div>
          <ListingGrid listings={newest.items} />
        </section>
      )}
    </div>
  );
}
