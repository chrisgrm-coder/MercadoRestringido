import type { ListingPageDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ListingGrid } from '@/components/catalog/listing-card';
import { AppliedFilters, SearchFilters } from '@/components/search/search-filters';
import { fill, getDictionary, plural } from '@/i18n';
import { apiGet } from '@/lib/api';
import { SORTS, parseSearchState, searchHref, toQuery } from '@/lib/search-params';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const t = getDictionary().search;
const PAGE_SIZE = 24;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { q } = parseSearchState(await searchParams);
  return { title: q ? fill(t.metaResults, { q }) : t.metaBrowse };
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const state = parseSearchState(await searchParams);
  const results = await apiGet<ListingPageDto>(
    `/api/v1/listings?${toQuery(state, { limit: String(PAGE_SIZE) })}`,
  );

  const categoryName = results?.appliedFilters.find((f) => f.param === 'category')?.label;
  const title = state.q ? `“${state.q}”` : (categoryName ?? t.allProducts);
  const totalPages = results ? Math.max(1, Math.ceil(results.total / results.limit)) : 1;

  return (
    <div className="grid gap-8 md:grid-cols-[240px_1fr]">
      <aside className="space-y-6 text-sm">
        <div>
          <h1 className="text-xl font-semibold">{title}</h1>
          {results && (
            <p className="text-muted-foreground" data-testid="result-count">
              {plural(results.total, t.resultOne, t.resultOther)}
            </p>
          )}
        </div>
        {results && <AppliedFilters state={state} applied={results.appliedFilters} />}
        {results && <SearchFilters state={state} results={results} />}
      </aside>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">{t.sortBy}</span>
          {SORTS.map((sort) => (
            <Link
              key={sort}
              href={searchHref(state, { sort })}
              aria-current={state.sort === sort ? 'true' : undefined}
              className={cn(
                'rounded-full px-3 py-1',
                state.sort === sort
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card hover:bg-muted',
              )}
            >
              {t.sorts[sort]}
            </Link>
          ))}
        </div>

        {!results && <p>{t.unavailable}</p>}
        {results && results.items.length === 0 && (
          <div className="rounded-xl bg-card p-8 text-center shadow-sm">
            <p className="font-medium">{t.noResultsTitle}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t.noResultsHint}</p>
          </div>
        )}
        {results && results.items.length > 0 && <ListingGrid listings={results.items} />}

        {results && totalPages > 1 && (
          <nav aria-label={t.pages} className="flex items-center justify-center gap-4 text-sm">
            {state.page > 1 ? (
              <Link
                href={searchHref(state, { page: state.page - 1 })}
                className="text-primary hover:underline"
              >
                {t.previous}
              </Link>
            ) : (
              <span className="text-muted-foreground">{t.previous}</span>
            )}
            <span>{fill(t.pageOf, { page: state.page, total: totalPages })}</span>
            {state.page < totalPages ? (
              <Link
                href={searchHref(state, { page: state.page + 1 })}
                className="text-primary hover:underline"
              >
                {t.next}
              </Link>
            ) : (
              <span className="text-muted-foreground">{t.next}</span>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
