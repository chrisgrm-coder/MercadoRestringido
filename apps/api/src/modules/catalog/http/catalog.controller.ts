import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CategoryAttributesDto,
  type CategoryTreeDto,
  type ListingDetailDto,
  type ListingTypeQuoteQuery,
  ListingTypeQuoteQuerySchema,
  type ListingTypeQuotesDto,
} from '@mr/contracts';
import { ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import { CatalogQueryService } from '../application/catalog-query.service.js';
import { FeeSchedule } from '../application/fee-schedule.js';

/** Public catalog: no session needed to browse. Search (`GET listings`) lives in the search module. */
@ApiTags('catalog')
@Controller({ version: '1' })
export class CatalogController {
  constructor(
    private readonly catalog: CatalogQueryService,
    private readonly fees: FeeSchedule,
  ) {}

  @Get('categories')
  @ApiOperation({ summary: 'Category tree (roots with their children)' })
  async categories(): Promise<CategoryTreeDto> {
    return { items: await this.catalog.categoryTree() };
  }

  @Get('categories/:id/attributes')
  @ApiOperation({ summary: 'Attributes a listing needs in a leaf category, with suggestions' })
  categoryAttributes(@Param('id') id: string): Promise<CategoryAttributesDto> {
    return this.catalog.categoryAttributes(id);
  }

  @Get('listing-types')
  @ApiOperation({ summary: 'Classic and Premium: fee, net amount and installments for a price' })
  @ApiZodQuery(ListingTypeQuoteQuerySchema)
  async listingTypes(
    @Query(new ZodPipe(ListingTypeQuoteQuerySchema)) query: ListingTypeQuoteQuery,
  ): Promise<ListingTypeQuotesDto> {
    return { items: await this.fees.quote(query.categoryId, query.price) };
  }

  @Get('listings/:id')
  @ApiOperation({ summary: 'Listing detail' })
  detail(@Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string) {
    return this.catalog.detail(id) satisfies Promise<ListingDetailDto>;
  }
}
