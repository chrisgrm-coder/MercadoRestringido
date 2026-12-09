import { Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { CatalogModule } from '../catalog/index.js';
import { RecommendationsService } from './application/recommendations.service.js';
import { SearchIndex } from './application/search-index.js';
import { SearchIndexer } from './application/search-indexer.js';
import { SearchService } from './application/search.service.js';
import { SearchController } from './http/search.controller.js';
import { MeilisearchSearchIndex } from './infrastructure/meilisearch.search-index.js';
import { PostgresSearchIndex } from './infrastructure/postgres.search-index.js';

@Module({
  imports: [CatalogModule],
  controllers: [SearchController],
  providers: [
    SearchService,
    RecommendationsService,
    SearchIndexer,
    {
      provide: SearchIndex,
      inject: [ENV, PrismaService],
      useFactory: (env: Env, prisma: PrismaService) =>
        env.SEARCH_BACKEND === 'postgres'
          ? new PostgresSearchIndex(prisma)
          : new MeilisearchSearchIndex(env),
    },
  ],
  exports: [SearchIndexer],
})
export class SearchModule {}
