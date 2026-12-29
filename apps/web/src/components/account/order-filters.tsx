import { type OrderFilter, OrderFilterSchema } from '@mr/contracts';
import Link from 'next/link';
import { getDictionary } from '@/i18n';
import { cn } from '@/lib/utils';

const t = getDictionary().account.filters;

/** The `?status=` of the page, or undefined for "all" and for anything unknown. */
export function parseOrderFilter(value: string | string[] | undefined): OrderFilter | undefined {
  return OrderFilterSchema.safeParse(value).data;
}

/** Links to the same list narrowed down to where the orders are. */
export function OrderFilters({
  role,
  current,
}: {
  role: 'buyer' | 'seller';
  current: OrderFilter | undefined;
}) {
  const base = role === 'buyer' ? '/account/purchases' : '/account/sales';
  return (
    <nav aria-label={t.label} className="flex flex-wrap gap-2" data-testid="order-filters">
      {[undefined, ...OrderFilterSchema.options].map((filter) => (
        <Link
          key={filter ?? 'all'}
          href={filter ? `${base}?status=${filter}` : base}
          aria-current={filter === current ? 'page' : undefined}
          className={cn(
            'rounded-full border px-3 py-1 text-sm',
            filter === current
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-card hover:bg-muted',
          )}
        >
          {t[role][filter ?? 'all']}
        </Link>
      ))}
    </nav>
  );
}
