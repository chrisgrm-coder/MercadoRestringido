import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { CatalogQueryService } from './application/catalog-query.service.js';
import { CatalogReader } from './application/catalog-reader.js';
import { FeeSchedule } from './application/fee-schedule.js';
import { PictureStore } from './application/picture-store.js';
import { SellerListingService } from './application/seller-listing.service.js';
import { CatalogController } from './http/catalog.controller.js';
import { PicturesController } from './http/pictures.controller.js';
import { SellerListingsController } from './http/seller-listings.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [CatalogController, SellerListingsController, PicturesController],
  providers: [CatalogQueryService, CatalogReader, FeeSchedule, PictureStore, SellerListingService],
  exports: [CatalogReader],
})
export class CatalogModule {}
