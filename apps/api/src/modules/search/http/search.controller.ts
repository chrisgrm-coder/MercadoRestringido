import {
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ListingPageDto,
  type ListingRecommendationsDto,
  type ListingQuery,
  ListingQuerySchema,
  type SearchSuggestionQuery,
  SearchSuggestionQuerySchema,
  type SearchSuggestionsDto,
} from '@mr/contracts';
import { ENV, type Env } from '../../../config/env.js';
import { ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import { RecommendationsService } from '../application/recommendations.service.js';
import { SearchIndexer } from '../application/search-indexer.js';
import { SearchService } from '../application/search.service.js';

/** Public search: no session needed to browse. */
@ApiTags('search')
@Controller({ version: '1' })
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly recommendations: RecommendationsService,
    private readonly indexer: SearchIndexer,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get('listings')
  @ApiOperation({ summary: 'Search and browse active listings, with facets and price ranges' })
  @ApiZodQuery(ListingQuerySchema)
  listings(@Query(new ZodPipe(ListingQuerySchema)) query: ListingQuery): Promise<ListingPageDto> {
    return this.search.search(query);
  }

  @Get('listings/:id/recommendations')
  @ApiOperation({
    summary: 'More from the same seller and related listings (shown after adding to the cart)',
  })
  recommend(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
  ): Promise<ListingRecommendationsDto> {
    return this.recommendations.forListing(id);
  }

  @Get('search/suggestions')
  @ApiOperation({ summary: 'Listing titles that match what the shopper is typing' })
  @ApiZodQuery(SearchSuggestionQuerySchema)
  suggestions(
    @Query(new ZodPipe(SearchSuggestionQuerySchema)) query: SearchSuggestionQuery,
  ): Promise<SearchSuggestionsDto> {
    return this.search.suggest(query.q);
  }

  /** Simulation tool (ENABLE_DEV_TOOLS): rebuild the index after editing the database by hand. */
  @Post('search/reindex')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rebuild the search index from the catalog (dev tools only)' })
  async reindex(): Promise<{ indexed: number }> {
    if (!this.env.ENABLE_DEV_TOOLS) throw new NotFoundException();
    return { indexed: await this.indexer.rebuild() };
  }
}
