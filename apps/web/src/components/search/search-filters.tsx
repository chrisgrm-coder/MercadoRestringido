import type { AppliedFilterDto, FacetDto, ListingPageDto } from '@mr/contracts';
import { X } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { fill, getDictionary } from '@/i18n';
import { formatMajor } from '@/lib/format';
import {
  type SearchState,
  clearFilters,
  searchHref,
  toQuery,
  withAttr,
  without,
} from '@/lib/search-params';

const t = getDictionary().search;
/** Values shown before "Ver todas". */
const VISIBLE_VALUES = 8;

export function priceLabel(min: number | null | undefined, max: number | null | undefined): string {
  if (min != null && max != null) {
    return fill(t.priceBetween, { min: formatMajor(min), max: formatMajor(max) });
  }
  if (max != null) return fill(t.priceUpTo, { max: formatMajor(max) });
  return fill(t.priceFrom, { min: formatMajor(min ?? 0) });
}

/** Chip text: names from catalog data, or fixed copy from the dictionary. */
function appliedLabel(filter: AppliedFilterDto, state: SearchState): string {
  switch (filter.param) {
    case 'condition':
      return t.conditions[filter.value] ?? filter.value;
    case 'shipping':
      return t.freeShipping;
    case 'discount':
      return t.withDiscount;
    case 'price':
      return priceLabel(state.priceMin, state.priceMax);
    default:
      return filter.label ?? filter.value;
  }
}

function facetTitle(facet: FacetDto): string {
  return facet.kind === 'attribute' ? (facet.name ?? facet.id) : t.facets[facet.kind];
}

function valueLabel(facet: FacetDto, label: string): string {
  if (facet.kind === 'condition') return t.conditions[label] ?? label;
  if (facet.kind === 'shipping') return t.freeShipping;
  if (facet.kind === 'discount') return t.withDiscount;
  return label;
}

function valueChange(state: SearchState, facet: FacetDto, value: string): Partial<SearchState> {
  switch (facet.kind) {
    case 'category':
      return { category: value };
    case 'condition':
      return { condition: value };
    case 'shipping':
      return { shipping: value };
    case 'discount':
      return { discount: true };
    case 'attribute':
      return withAttr(state, facet.id, value);
  }
}

function FacetValues({ state, facet }: { state: SearchState; facet: FacetDto }) {
  const item = (value: FacetDto['values'][number]) => (
    <li key={value.value}>
      <Link
        href={searchHref(state, valueChange(state, facet, value.value))}
        className="hover:underline"
      >
        {valueLabel(facet, value.label)}{' '}
        <span className="text-muted-foreground">({value.count})</span>
      </Link>
    </li>
  );
  const visible = facet.values.slice(0, VISIBLE_VALUES);
  const rest = facet.values.slice(VISIBLE_VALUES);
  return (
    <>
      <ul className="space-y-1">{visible.map(item)}</ul>
      {rest.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-primary hover:underline group-open:hidden">
            {t.showMore}
          </summary>
          <ul className="space-y-1">{rest.map(item)}</ul>
        </details>
      )}
    </>
  );
}

/** Price ranges with counts plus a min-max form (a plain GET form: works without JS). */
function PriceFacet({ state, results }: { state: SearchState; results: ListingPageDto }) {
  const hasPrice = state.priceMin !== undefined || state.priceMax !== undefined;
  if (hasPrice || results.total === 0) return null;
  // The form submits min and max; everything else rides along in hidden inputs.
  const hidden = new URLSearchParams(
    toQuery({ ...state, page: 1, priceMin: undefined, priceMax: undefined }),
  );
  return (
    <section className="space-y-2">
      <h3 className="font-medium">{t.facets.price}</h3>
      {results.priceRanges.length > 0 && (
        <ul className="space-y-1">
          {results.priceRanges.map((range) => (
            <li key={`${range.min}-${range.max}`}>
              <Link
                href={searchHref(state, {
                  priceMin: range.min ?? undefined,
                  priceMax: range.max ?? undefined,
                })}
                className="hover:underline"
              >
                {priceLabel(range.min, range.max)}{' '}
                <span className="text-muted-foreground">({range.count})</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <form action="/search" className="flex items-center gap-2">
        {[...hidden.entries()].map(([name, value], i) => (
          <input key={`${name}-${i}`} type="hidden" name={name} value={value} />
        ))}
        <input
          name="priceMin"
          inputMode="numeric"
          placeholder={t.priceMin}
          aria-label={t.priceMin}
          className="h-8 w-full min-w-0 rounded-md border bg-card px-2"
        />
        <span aria-hidden>–</span>
        <input
          name="priceMax"
          inputMode="numeric"
          placeholder={t.priceMax}
          aria-label={t.priceMax}
          className="h-8 w-full min-w-0 rounded-md border bg-card px-2"
        />
        <Button type="submit" size="sm" variant="ghost" aria-label={t.priceApply}>
          ›
        </Button>
      </form>
    </section>
  );
}

export function AppliedFilters({
  state,
  applied,
}: {
  state: SearchState;
  applied: AppliedFilterDto[];
}) {
  if (applied.length === 0) return null;
  return (
    <section aria-label={t.appliedFilters} className="space-y-2">
      <ul className="flex flex-wrap gap-2">
        {applied.map((filter) => {
          const label = appliedLabel(filter, state);
          return (
            <li key={`${filter.param}-${filter.value}`}>
              <Link
                href={searchHref(state, without(state, filter))}
                aria-label={fill(t.removeFilter, { label })}
                className="inline-flex items-center gap-1 rounded-full bg-card px-3 py-1 shadow-sm hover:bg-muted"
                data-testid="applied-filter"
              >
                {label}
                <X className="size-3" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      {applied.length > 1 && (
        <Link href={searchHref(state, clearFilters())} className="text-primary hover:underline">
          {t.clearFilters}
        </Link>
      )}
    </section>
  );
}

export function SearchFilters({ state, results }: { state: SearchState; results: ListingPageDto }) {
  // Price goes after the fixed filters and before the attributes, as on large marketplaces.
  const fixed = results.facets.filter((f) => f.kind !== 'attribute');
  const attributes = results.facets.filter((f) => f.kind === 'attribute');
  const facet = (f: FacetDto) => (
    <section key={f.id} className="space-y-2" data-testid={`facet-${f.id}`}>
      <h3 className="font-medium">{facetTitle(f)}</h3>
      <FacetValues state={state} facet={f} />
    </section>
  );
  return (
    <nav aria-label={t.filters} className="space-y-6">
      {fixed.map(facet)}
      <PriceFacet state={state} results={results} />
      {attributes.map(facet)}
    </nav>
  );
}
