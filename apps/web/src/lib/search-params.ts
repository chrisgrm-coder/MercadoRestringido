import type { AppliedFilterDto, ListingSort } from '@mr/contracts';

export const SORTS: readonly ListingSort[] = ['relevance', 'price_asc', 'price_desc', 'newest'];

/** Everything the search page keeps in its URL. */
export interface SearchState {
  q?: string;
  category?: string;
  sort: ListingSort;
  page: number;
  priceMin?: number;
  priceMax?: number;
  condition?: string;
  shipping?: string;
  discount?: boolean;
  /** `attributeId:value`, one per attribute. */
  attr: string[];
}

type RawParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

function many(value: string | string[] | undefined): string[] {
  return (Array.isArray(value) ? value : value === undefined ? [] : [value])
    .map((v) => v.trim())
    .filter(Boolean);
}

function amount(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const digits = value.replace(/[^\d]/g, '');
  return digits ? Number(digits) : undefined;
}

/** Reads the page's query string, dropping anything malformed instead of failing. */
export function parseSearchState(params: RawParams): SearchState {
  const sort = one(params.sort);
  const attrs = new Map<string, string>();
  for (const filter of many(params.attr)) {
    const colon = filter.indexOf(':');
    if (colon > 0 && colon < filter.length - 1) attrs.set(filter.slice(0, colon), filter);
  }
  return {
    q: one(params.q),
    category: one(params.category),
    sort: SORTS.includes(sort as ListingSort) ? (sort as ListingSort) : 'relevance',
    page: Math.max(1, Math.floor(Number(one(params.page))) || 1),
    priceMin: amount(one(params.priceMin)),
    priceMax: amount(one(params.priceMax)),
    condition: one(params.condition),
    shipping: one(params.shipping),
    discount: one(params.discount) === '1' || undefined,
    attr: [...attrs.values()],
  };
}

/** The query string for the page URL (and, with `limit`, for the API). */
export function toQuery(state: SearchState, extra: Record<string, string> = {}): string {
  const query = new URLSearchParams();
  if (state.q) query.set('q', state.q);
  if (state.category) query.set('category', state.category);
  if (state.priceMin !== undefined) query.set('priceMin', String(state.priceMin));
  if (state.priceMax !== undefined) query.set('priceMax', String(state.priceMax));
  if (state.condition) query.set('condition', state.condition);
  if (state.shipping) query.set('shipping', state.shipping);
  if (state.discount) query.set('discount', '1');
  for (const filter of state.attr) query.append('attr', filter);
  if (state.sort !== 'relevance') query.set('sort', state.sort);
  if (state.page > 1) query.set('page', String(state.page));
  for (const [key, value] of Object.entries(extra)) query.set(key, value);
  return query.toString();
}

/** A link to the search page with some changes; any filter change goes back to page 1. */
export function searchHref(state: SearchState, changes: Partial<SearchState>): string {
  const next: SearchState = { ...state, page: 1, ...changes };
  const query = toQuery(next);
  return query ? `/search?${query}` : '/search';
}

/** Adds an attribute filter, replacing another value of the same attribute. */
export function withAttr(state: SearchState, id: string, value: string): Partial<SearchState> {
  return { attr: [...state.attr.filter((f) => !f.startsWith(`${id}:`)), `${id}:${value}`] };
}

/** The change that removes one applied filter (a chip). */
export function without(state: SearchState, filter: AppliedFilterDto): Partial<SearchState> {
  switch (filter.param) {
    case 'category':
      return { category: undefined };
    case 'condition':
      return { condition: undefined };
    case 'shipping':
      return { shipping: undefined };
    case 'discount':
      return { discount: undefined };
    case 'price':
      return { priceMin: undefined, priceMax: undefined };
    case 'attr':
      return { attr: state.attr.filter((f) => f !== filter.value) };
  }
}

/** Removes every filter but keeps the text and the sort. */
export function clearFilters(): Partial<SearchState> {
  return {
    category: undefined,
    priceMin: undefined,
    priceMax: undefined,
    condition: undefined,
    shipping: undefined,
    discount: undefined,
    attr: [],
  };
}
