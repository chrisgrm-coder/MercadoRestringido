import type { CategoryTreeDto, ListingPageDto, ListingSort } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ListingGrid } from '@/components/catalog/listing-card';
import { apiGet } from '@/lib/api';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SORTS: { value: ListingSort; label: string }[] = [
  { value: 'relevance', label: 'Most relevant' },
  { value: 'price_asc', label: 'Lowest price' },
  { value: 'price_desc', label: 'Highest price' },
  { value: 'newest', label: 'Newest' },
];

function one(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const q = one((await searchParams).q);
  return { title: q ? `Results for "${q}"` : 'Browse' };
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const q = one(params.q);
  const category = one(params.category);
  const sort = (SORTS.find((s) => s.value === one(params.sort))?.value ??
    'relevance') as ListingSort;
  const page = Math.max(1, Number(one(params.page)) || 1);

  const query = new URLSearchParams({ sort, page: String(page), limit: '24' });
  if (q) query.set('q', q);
  if (category) query.set('category', category);

  const [results, tree] = await Promise.all([
    apiGet<ListingPageDto>(`/api/v1/listings?${query}`),
    apiGet<CategoryTreeDto>('/api/v1/categories'),
  ]);

  const href = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = { q, category, sort, ...changes };
    for (const [key, value] of Object.entries(merged)) {
      if (value && !(key === 'sort' && value === 'relevance')) next.set(key, value);
    }
    return `/search?${next}`;
  };

  const flat = tree?.items.flatMap((root) => [root, ...(root.children ?? [])]) ?? [];
  const currentCategory = flat.find((c) => c.id === category);
  const totalPages = results ? Math.max(1, Math.ceil(results.total / results.limit)) : 1;

  return (
    <div className="grid gap-8 md:grid-cols-[220px_1fr]">
      <aside className="space-y-6 text-sm">
        <div>
          <h1 className="text-xl font-semibold">
            {q ? `“${q}”` : (currentCategory?.name ?? 'All products')}
          </h1>
          {results && (
            <p className="text-muted-foreground" data-testid="result-count">
              {results.total} {results.total === 1 ? 'result' : 'results'}
            </p>
          )}
        </div>
        <nav aria-label="Filter by category" className="space-y-2">
          <h2 className="font-medium">Categories</h2>
          <ul className="space-y-1">
            <li>
              <Link
                href={href({ category: undefined, page: undefined })}
                className={cn('hover:underline', !category && 'font-medium text-primary')}
              >
                All
              </Link>
            </li>
            {tree?.items.map((root) => (
              <li key={root.id}>
                <Link
                  href={href({ category: root.id, page: undefined })}
                  className={cn(
                    'hover:underline',
                    category === root.id && 'font-medium text-primary',
                  )}
                >
                  {root.name}
                </Link>
                <ul className="ml-3 mt-1 space-y-1">
                  {root.children?.map((child) => (
                    <li key={child.id}>
                      <Link
                        href={href({ category: child.id, page: undefined })}
                        className={cn(
                          'text-muted-foreground hover:underline',
                          category === child.id && 'font-medium text-primary',
                        )}
                      >
                        {child.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">Sort by</span>
          {SORTS.map((option) => (
            <Link
              key={option.value}
              href={href({ sort: option.value, page: undefined })}
              aria-current={sort === option.value ? 'true' : undefined}
              className={cn(
                'rounded-full px-3 py-1',
                sort === option.value
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card hover:bg-muted',
              )}
            >
              {option.label}
            </Link>
          ))}
        </div>

        {!results && <p>Search is unavailable right now. Try again in a moment.</p>}
        {results && results.items.length === 0 && (
          <div className="rounded-xl bg-card p-8 text-center shadow-sm">
            <p className="font-medium">No products match your search.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Check the spelling or try fewer words.
            </p>
          </div>
        )}
        {results && results.items.length > 0 && <ListingGrid listings={results.items} />}

        {results && totalPages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-center gap-4 text-sm">
            {page > 1 ? (
              <Link
                href={href({ page: String(page - 1) })}
                className="text-primary hover:underline"
              >
                ← Previous
              </Link>
            ) : (
              <span className="text-muted-foreground">← Previous</span>
            )}
            <span>
              Page {page} of {totalPages}
            </span>
            {page < totalPages ? (
              <Link
                href={href({ page: String(page + 1) })}
                className="text-primary hover:underline"
              >
                Next →
              </Link>
            ) : (
              <span className="text-muted-foreground">Next →</span>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
