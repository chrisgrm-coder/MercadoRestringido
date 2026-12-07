import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { CatalogQueryService } from './application/catalog-query.service.js';
import { CatalogReader } from './application/catalog-reader.js';
import { FeeSchedule } from './application/fee-schedule.js';
import { SellerListingService } from './application/seller-listing.service.js';
import { CatalogController } from './http/catalog.controller.js';
import { SellerListingsController } from './http/seller-listings.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogController, SellerListingsController],
  providers: [CatalogQueryService, CatalogReader, FeeSchedule, SellerListingService],
  exports: [CatalogReader],
})
export class CatalogModule {}
