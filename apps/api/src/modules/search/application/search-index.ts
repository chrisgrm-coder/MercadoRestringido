import type { ListingSort } from '@mr/contracts';
import type { SearchDocument } from './search-document.js';

/** Filters in effect. Each one narrows the result (they combine with AND). */
export interface SearchFilters {
  /** Leaf or root category. */
  categoryId?: string;
  sellerId?: string;
  /** Major units, inclusive. */
  priceMin?: number;
  priceMax?: number;
  condition?: string;
  freeShipping?: boolean;
  discount?: boolean;
  /** One value per attribute. */
  attrs: { id: string; value: string }[];
}

export interface SearchRequest {
  text?: string;
  filters: SearchFilters;
  sort: ListingSort;
  page: number;
  limit: number;
  /** Attribute ids whose value counts are wanted. */
  facetAttributes: string[];
}

export interface FacetCounts {
  /** Results per leaf category. */
  categoryId: Record<string, number>;
  condition: Record<string, number>;
  freeShipping: number;
  hasDiscount: number;
  attrs: Record<string, Record<string, number>>;
}

export interface SearchResult {
  hits: SearchDocument[];
  total: number;
  facets: FacetCounts;
  /** Cheapest and dearest result (major units); null without results. */
  priceStats: { min: number; max: number } | null;
}

/** A price range in major units; an open end is null. Bounds are inclusive. */
export interface PriceRange {
  min: number | null;
  max: number | null;
}

/**
 * Port to the search engine. The catalog is the source of truth: an index only holds a
 * projection of active listings, rebuilt from catalog events or by a full reindex.
 * Writes may be asynchronous; pass `wait` when the caller must read its own write.
 */
export abstract class SearchIndex {
  abstract upsert(documents: SearchDocument[], options?: { wait?: boolean }): Promise<void>;
  abstract remove(ids: string[], options?: { wait?: boolean }): Promise<void>;
  /** Replaces the whole index and waits until it is searchable. */
  abstract replaceAll(documents: SearchDocument[]): Promise<void>;
  abstract count(): Promise<number>;
  abstract search(request: SearchRequest): Promise<SearchResult>;
  /** How many results of `request` fall in each range. */
  abstract countPriceRanges(request: SearchRequest, ranges: PriceRange[]): Promise<number[]>;
  /** Titles that match what the shopper is typing, best sellers first. */
  abstract suggest(text: string, limit: number): Promise<string[]>;
}
