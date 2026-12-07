import type { SellerListingPageDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MyListingRow } from '@/components/account/my-listing-row';
import { Alert } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fill, getDictionary } from '@/i18n';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

const t = getDictionary().myListings;

export const metadata: Metadata = { title: t.meta };

const TABS = ['all', 'active', 'paused', 'closed'] as const;
type Tab = (typeof TABS)[number];
const LIMIT = 20;

/** "Mis publicaciones": the seller's listings by status, with quick actions. */
export default async function MyListingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string; published?: string }>;
}) {
  const params = await searchParams;
  const tab: Tab = TABS.includes(params.status as Tab) ? (params.status as Tab) : 'all';
  const q = params.q?.trim().slice(0, 120) ?? '';
  const page = Math.max(1, Math.min(500, Number(params.page) || 1));
  const query = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (tab !== 'all') query.set('status', tab);
  if (q) query.set('q', q);
  const result = await apiFetch<SellerListingPageDto>(`/api/v1/me/listings?${query}`);
  if (!result.ok && result.status === 403) redirect('/sell');

  const href = (overrides: { status?: Tab; page?: number }) => {
    const next = new URLSearchParams();
    const status = overrides.status ?? tab;
    if (status !== 'all') next.set('status', status);
    if (q) next.set('q', q);
    if (overrides.page && overrides.page > 1) next.set('page', String(overrides.page));
    const text = next.toString();
    return `/account/listings${text ? `?${text}` : ''}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <Link href="/sell/new" className={buttonVariants()} data-testid="publish-link">
          {t.publish}
        </Link>
      </div>
      {params.published && (
        <Alert variant="success" data-testid="listing-published">
          {t.published}{' '}
          <Link
            href={`/listing/${params.published}`}
            className="font-medium text-primary underline"
          >
            {t.seeListing}
          </Link>
        </Alert>
      )}
      {!result.ok ? (
        <Alert variant="error">{t.loadError}</Alert>
      ) : (
        <>
          <nav className="flex flex-wrap gap-2" aria-label={t.title}>
            {TABS.map((value) => {
              const counts = result.data.counts;
              const count =
                value === 'all' ? counts.active + counts.paused + counts.closed : counts[value];
              return (
                <Link
                  key={value}
                  href={href({ status: value })}
                  aria-current={tab === value ? 'page' : undefined}
                  className={cn(
                    'rounded-full px-3 py-1 text-sm',
                    tab === value ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
                  )}
                >
                  {t.tabs[value]} ({count})
                </Link>
              );
            })}
          </nav>
          {/* GET form: the search lives in the URL, so it works before hydration too. */}
          <form action="/account/listings" className="flex max-w-md gap-2" role="search">
            {tab !== 'all' && <input type="hidden" name="status" value={tab} />}
            <Input name="q" defaultValue={q} aria-label={t.search} placeholder={t.search} />
            <button type="submit" className={buttonVariants({ variant: 'outline' })}>
              {t.searchButton}
            </button>
          </form>
          {result.data.items.length === 0 ? (
            <p className="rounded-xl bg-card p-8 text-center shadow-sm">
              {tab === 'all' && !q ? t.emptyAll : t.empty}
            </p>
          ) : (
            <ul className="space-y-3">
              {result.data.items.map((listing) => (
                <MyListingRow key={listing.id} listing={listing} />
              ))}
            </ul>
          )}
          {result.data.total > LIMIT && (
            <nav className="flex items-center justify-between text-sm">
              {page > 1 ? <Link href={href({ page: page - 1 })}>{t.previous}</Link> : <span />}
              <span className="text-muted-foreground">
                {fill(t.pageOf, { page, total: Math.ceil(result.data.total / LIMIT) })}
              </span>
              {page * LIMIT < result.data.total ? (
                <Link href={href({ page: page + 1 })}>{t.next}</Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
