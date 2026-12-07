import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { CatalogReader, LISTING_CHANGED, type ListingChangedPayload } from '../../catalog/index.js';
import { toSearchDocument } from './search-document.js';
import { SearchIndex } from './search-index.js';

/**
 * Keeps the search index in step with the catalog: a full rebuild when the API starts (the
 * seed and manual database edits emit no events) and one listing at a time on
 * `catalog.listing_changed`. Indexing is idempotent, so redelivered events are harmless.
 */
@Injectable()
export class SearchIndexer implements OnModuleInit, OnApplicationBootstrap {
  static readonly NAME = 'search.index_listing';
  private readonly logger = new Logger(SearchIndexer.name);

  constructor(
    private readonly bus: EventBus,
    private readonly catalog: CatalogReader,
    private readonly index: SearchIndex,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe<ListingChangedPayload>(LISTING_CHANGED, SearchIndexer.NAME, (event) =>
      this.refresh([event.payload.listingId]),
    );
  }

  /** Startup must not fail when the search engine is down: browsing just answers 503. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const count = await this.rebuild();
      this.logger.log(`Search index rebuilt with ${count} listings`);
    } catch (error) {
      this.logger.warn(`Search index not rebuilt: ${String(error)}`);
    }
  }

  /** Replaces the whole index with the active listings. Returns how many were indexed. */
  async rebuild(): Promise<number> {
    const facts = await this.catalog.searchFacts();
    const documents = facts.filter((f) => f.status === 'active').map(toSearchDocument);
    await this.index.replaceAll(documents);
    return documents.length;
  }

  /** Re-reads some listings and indexes or removes them. Waits until they are searchable. */
  async refresh(listingIds: string[]): Promise<void> {
    const facts = await this.catalog.searchFacts(listingIds);
    const active = facts.filter((f) => f.status === 'active');
    const activeIds = new Set(active.map((f) => f.id));
    await this.index.upsert(active.map(toSearchDocument), { wait: true });
    await this.index.remove(
      listingIds.filter((id) => !activeIds.has(id)),
      { wait: true },
    );
  }
}
