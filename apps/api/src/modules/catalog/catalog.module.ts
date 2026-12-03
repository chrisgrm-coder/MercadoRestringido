import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { CatalogQueryService } from './application/catalog-query.service.js';
import { CatalogReader } from './application/catalog-reader.js';
import { CatalogController } from './http/catalog.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogController],
  providers: [CatalogQueryService, CatalogReader],
  exports: [CatalogReader],
})
export class CatalogModule {}
