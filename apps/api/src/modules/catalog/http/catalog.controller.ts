import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CategoryTreeDto, ListingDetailDto } from '@mr/contracts';
import { CatalogQueryService } from '../application/catalog-query.service.js';

/** Public catalog: no session needed to browse. Search (`GET listings`) lives in the search module. */
@ApiTags('catalog')
@Controller({ version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogQueryService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Category tree (roots with their children)' })
  async categories(): Promise<CategoryTreeDto> {
    return { items: await this.catalog.categoryTree() };
  }

  @Get('listings/:id')
  @ApiOperation({ summary: 'Listing detail' })
  detail(@Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string) {
    return this.catalog.detail(id) satisfies Promise<ListingDetailDto>;
  }
}
