import type { ListingSort } from '@mr/contracts';
import type { Settings } from 'meilisearch';
import type { PriceRange, SearchFilters } from '../application/search-index.js';

/**
 * Index settings. Text matches title, brand and category names (in that order of weight);
 * without a query, or between equally good matches, best sellers and newer listings come first.
 */
export const MEILI_SETTINGS: Settings = {
  searchableAttributes: ['title', 'brand', 'categoryNames'],
  // `attrs` makes every `attrs.<id>` filterable and facetable.
  filterableAttributes: [
    'categoryId',
    'categoryIds',
    'sellerId',
    'price',
    'condition',
    'freeShipping',
    'hasDiscount',
    'attrs',
  ],
  sortableAttributes: ['price', 'listedAt', 'soldQuantity'],
  rankingRules: [
    'words',
    'typo',
    'proximity',
    'attribute',
    'sort',
    'exactness',
    'exposure:desc',
    'soldQuantity:desc',
    'listedAt:desc',
  ],
  localizedAttributes: [{ attributePatterns: ['*'], locales: ['spa'] }],
  // 500 pages of 48 results (the query schema's limits).
  pagination: { maxTotalHits: 24_000 },
  faceting: { maxValuesPerFacet: 200 },
};

/** A string literal in Meilisearch's filter syntax. */
export function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Meilisearch filter expressions that AND together into `filters`. */
export function meiliFilter(filters: SearchFilters, range?: PriceRange): string[] {
  const parts: string[] = [];
  if (filters.categoryId !== undefined) parts.push(`categoryIds = ${quote(filters.categoryId)}`);
  if (filters.sellerId !== undefined) parts.push(`sellerId = ${quote(filters.sellerId)}`);
  if (filters.priceMin !== undefined) parts.push(`price >= ${filters.priceMin}`);
  if (filters.priceMax !== undefined) parts.push(`price <= ${filters.priceMax}`);
  if (filters.condition !== undefined) parts.push(`condition = ${quote(filters.condition)}`);
  if (filters.freeShipping) parts.push('freeShipping = true');
  if (filters.discount) parts.push('hasDiscount = true');
  for (const { id, value } of filters.attrs) parts.push(`attrs.${attrField(id)} = ${quote(value)}`);
  if (range?.min != null) parts.push(`price >= ${range.min}`);
  if (range?.max != null) parts.push(`price <= ${range.max}`);
  return parts;
}

export function meiliSort(sort: ListingSort): string[] | undefined {
  switch (sort) {
    case 'price_asc':
      return ['price:asc'];
    case 'price_desc':
      return ['price:desc'];
    case 'newest':
      return ['listedAt:desc'];
    case 'relevance':
      return undefined; // ranking rules decide
  }
}

/** Attribute ids become field names, so only safe ids get through. */
export function attrField(id: string): string {
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(id)) throw new Error(`Invalid attribute id ${id}`);
  return id;
}
