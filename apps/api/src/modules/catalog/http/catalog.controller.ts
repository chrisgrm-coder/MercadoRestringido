import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CategoryTreeDto,
  type ListingDetailDto,
  type ListingPageDto,
  type ListingQuery,
  ListingQuerySchema,
} from '@mr/contracts';
import { ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import { CatalogQueryService } from '../application/catalog-query.service.js';

/** Public catalog: no session needed to browse. */
@ApiTags('catalog')
@Controller({ version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogQueryService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Category tree (roots with their children)' })
  async categories(): Promise<CategoryTreeDto> {
    return { items: await this.catalog.categoryTree() };
  }

  @Get('listings')
  @ApiOperation({ summary: 'Search and browse active listings' })
  @ApiZodQuery(ListingQuerySchema)
  search(@Query(new ZodPipe(ListingQuerySchema)) query: ListingQuery): Promise<ListingPageDto> {
    return this.catalog.search(query);
  }

  @Get('listings/:id')
  @ApiOperation({ summary: 'Listing detail' })
  detail(@Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string) {
    return this.catalog.detail(id) satisfies Promise<ListingDetailDto>;
  }
}
