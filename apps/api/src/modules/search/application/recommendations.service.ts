import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ListingRecommendationsDto,
  type ListingSummaryDto,
  RECOMMENDATIONS_PER_LIST,
} from '@mr/contracts';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { CatalogReader } from '../../catalog/index.js';
import { toListingSummary } from './search-document.js';
import { SearchIndex, type SearchFilters } from './search-index.js';

/**
 * "More from this seller" and "related" listings for a listing, read from the search index
 * (active listings only). Shown after adding to the cart; each list skips the listing itself,
 * anything sold out and anything an earlier list already has.
 */
@Injectable()
export class RecommendationsService {
  constructor(
    private readonly index: SearchIndex,
    private readonly catalog: CatalogReader,
  ) {}

  async forListing(listingId: string): Promise<ListingRecommendationsDto> {
    // From the catalog, not the index: a paused listing still has a seller and a category.
    const [facts] = await this.catalog.searchFacts([listingId]);
    if (!facts) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'listing_not_found', 'Listing not found.');
    }
    const shown = new Set([listingId]);
    const [leaf, root] = facts.categoryIds;

    const fromSeller = await this.pick({ sellerId: facts.sellerId }, shown);
    const related = await this.pick({ categoryId: leaf }, shown);
    if (root && related.length < RECOMMENDATIONS_PER_LIST) {
      related.push(...(await this.pick({ categoryId: root }, shown, related.length)));
    }
    return { fromSeller, related };
  }

  /** The best matches not shown yet, up to the list size; marks them as shown. */
  private async pick(
    filters: Omit<SearchFilters, 'attrs'>,
    shown: Set<string>,
    alreadyInList = 0,
  ): Promise<ListingSummaryDto[]> {
    const wanted = RECOMMENDATIONS_PER_LIST - alreadyInList;
    const result = await this.index.search({
      filters: { ...filters, attrs: [] },
      sort: 'relevance',
      page: 1,
      // Room for the ones to skip; 48 is the index's page limit.
      limit: Math.min(48, wanted + shown.size),
      facetAttributes: [],
    });
    const picked = result.hits
      .filter((doc) => !shown.has(doc.id) && doc.availableQuantity > 0)
      .slice(0, wanted);
    for (const doc of picked) shown.add(doc.id);
    return picked.map(toListingSummary);
  }
}
