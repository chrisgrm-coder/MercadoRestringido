import { Injectable } from '@nestjs/common';
import type {
  AppliedFilterDto,
  FacetDto,
  ListingPageDto,
  ListingQuery,
  PriceRangeDto,
  SearchSuggestionsDto,
} from '@mr/contracts';
import { CatalogReader, type SearchableCategory } from '../../catalog/index.js';
import { suggestPriceRanges } from './price-ranges.js';
import { toListingSummary } from './search-document.js';
import { type FacetCounts, SearchIndex, type SearchRequest } from './search-index.js';

const SUGGESTION_LIMIT = 6;

/** The search page: results plus the sidebar (facets, price ranges) and the applied filters. */
@Injectable()
export class SearchService {
  constructor(
    private readonly index: SearchIndex,
    private readonly catalog: CatalogReader,
  ) {}

  async search(query: ListingQuery): Promise<ListingPageDto> {
    const [categories, attributeNames] = await Promise.all([
      this.catalog.searchableCategories(),
      this.catalog.attributeNames(),
    ]);
    const byId = new Map(categories.map((c) => [c.id, c]));
    const attrs = query.attr.map((filter) => {
      const colon = filter.indexOf(':');
      return { id: filter.slice(0, colon), value: filter.slice(colon + 1) };
    });
    const category = query.category === undefined ? undefined : byId.get(query.category);
    const appliedAttrIds = new Set(attrs.map((a) => a.id));
    const facetAttributes = filterableAttributes(category, categories).filter(
      (id) => !appliedAttrIds.has(id),
    );

    const request: SearchRequest = {
      text: query.q || undefined,
      filters: {
        categoryId: query.category,
        priceMin: query.priceMin,
        priceMax: query.priceMax,
        condition: query.condition,
        freeShipping: query.shipping === 'free' || undefined,
        discount: query.discount,
        attrs,
      },
      sort: query.sort,
      page: query.page,
      limit: query.limit,
      facetAttributes,
    };
    const result = await this.index.search(request);

    let priceRanges: PriceRangeDto[] = [];
    const hasPriceFilter = query.priceMin !== undefined || query.priceMax !== undefined;
    if (!hasPriceFilter && result.priceStats) {
      const ranges = suggestPriceRanges(result.priceStats.min, result.priceStats.max);
      const counts = await this.index.countPriceRanges(request, ranges);
      priceRanges = ranges
        .map((range, i) => ({ ...range, count: counts[i] ?? 0 }))
        .filter((range) => range.count > 0);
    }

    return {
      items: result.hits.map(toListingSummary),
      page: query.page,
      limit: query.limit,
      total: result.total,
      facets: buildFacets(query, result.facets, facetAttributes, byId, attributeNames),
      priceRanges,
      appliedFilters: appliedFilters(query, attrs, byId),
    };
  }

  async suggest(text: string): Promise<SearchSuggestionsDto> {
    const titles = await this.index.suggest(text, SUGGESTION_LIMIT);
    return { items: titles.map((title) => ({ text: title })) };
  }
}

/**
 * Attributes worth offering as filters: a leaf's own filterable attributes; for a root, those
 * of its leaves; without a category, none (the category facet narrows first).
 */
function filterableAttributes(
  category: SearchableCategory | undefined,
  categories: SearchableCategory[],
): string[] {
  if (!category) return [];
  const scope =
    category.parentId === null ? categories.filter((c) => c.parentId === category.id) : [category];
  return [...new Set(scope.flatMap((c) => c.filterableAttributes.map((a) => a.id)))];
}

const byCount = (a: { count: number }, b: { count: number }) => b.count - a.count;

function buildFacets(
  query: ListingQuery,
  counts: FacetCounts,
  facetAttributes: string[],
  categories: Map<string, SearchableCategory>,
  attributeNames: Map<string, string>,
): FacetDto[] {
  const facets: FacetDto[] = [];
  const add = (facet: FacetDto) => {
    if (facet.values.length > 0) facets.push(facet);
  };

  // Once a leaf is chosen there is nothing narrower to offer.
  const selected = query.category === undefined ? undefined : categories.get(query.category);
  if (!selected || selected.parentId === null) {
    add({
      kind: 'category',
      id: 'category',
      name: null,
      values: Object.entries(counts.categoryId)
        .map(([id, count]) => ({ value: id, label: categories.get(id)?.name ?? id, count }))
        .sort(byCount),
    });
  }
  if (!query.condition) {
    add({
      kind: 'condition',
      id: 'condition',
      name: null,
      values: Object.entries(counts.condition)
        .map(([value, count]) => ({ value, label: value, count }))
        .sort(byCount),
    });
  }
  if (!query.shipping && counts.freeShipping > 0) {
    add({
      kind: 'shipping',
      id: 'shipping',
      name: null,
      values: [{ value: 'free', label: 'free', count: counts.freeShipping }],
    });
  }
  if (!query.discount && counts.hasDiscount > 0) {
    add({
      kind: 'discount',
      id: 'discount',
      name: null,
      values: [{ value: '1', label: '1', count: counts.hasDiscount }],
    });
  }
  for (const id of facetAttributes) {
    add({
      kind: 'attribute',
      id,
      name: attributeNames.get(id) ?? id,
      values: Object.entries(counts.attrs[id] ?? {})
        .map(([value, count]) => ({ value, label: value, count }))
        .sort((a, b) => byCount(a, b) || a.value.localeCompare(b.value, 'es')),
    });
  }
  return facets;
}

function appliedFilters(
  query: ListingQuery,
  attrs: { id: string; value: string }[],
  categories: Map<string, SearchableCategory>,
): AppliedFilterDto[] {
  const applied: AppliedFilterDto[] = [];
  if (query.category !== undefined) {
    applied.push({
      param: 'category',
      value: query.category,
      label: categories.get(query.category)?.name ?? null,
    });
  }
  if (query.condition) applied.push({ param: 'condition', value: query.condition, label: null });
  if (query.shipping) applied.push({ param: 'shipping', value: query.shipping, label: null });
  if (query.discount) applied.push({ param: 'discount', value: '1', label: null });
  if (query.priceMin !== undefined || query.priceMax !== undefined) {
    applied.push({
      param: 'price',
      value: `${query.priceMin ?? ''}-${query.priceMax ?? ''}`,
      label: null,
    });
  }
  for (const { id, value } of attrs) {
    applied.push({ param: 'attr', value: `${id}:${value}`, label: value });
  }
  return applied;
}
