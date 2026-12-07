import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type EnqueuedTaskPromise,
  type Index,
  Meilisearch,
  MeilisearchApiError,
} from 'meilisearch';
import { ENV, type Env } from '../../../config/env.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import type { SearchDocument } from '../application/search-document.js';
import {
  type FacetCounts,
  type PriceRange,
  SearchIndex,
  type SearchRequest,
  type SearchResult,
} from '../application/search-index.js';
import { MEILI_SETTINGS, attrField, meiliFilter, meiliSort } from './meili-query.js';

const REQUEST_TIMEOUT_MS = 5_000;
/** Indexing the whole catalog takes a few seconds; leave room for slow machines. */
const TASK_TIMEOUT_MS = 120_000;

/** Search through a local Meilisearch (typo tolerance, fast facets). */
@Injectable()
export class MeilisearchSearchIndex extends SearchIndex {
  private readonly logger = new Logger(MeilisearchSearchIndex.name);
  private readonly client: Meilisearch;
  private readonly uid: string;
  private ready?: Promise<void>;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.client = new Meilisearch({
      host: env.MEILI_URL,
      apiKey: env.MEILI_MASTER_KEY,
      timeout: REQUEST_TIMEOUT_MS,
    });
    this.uid = env.SEARCH_INDEX;
  }

  async upsert(documents: SearchDocument[], options: { wait?: boolean } = {}): Promise<void> {
    if (documents.length === 0) return;
    const index = await this.index();
    await this.run(index.addDocuments(documents, { primaryKey: 'id' }), options.wait);
  }

  async remove(ids: string[], options: { wait?: boolean } = {}): Promise<void> {
    if (ids.length === 0) return;
    const index = await this.index();
    await this.run(index.deleteDocuments(ids), options.wait);
  }

  /** Builds a fresh index on the side and swaps it in, so searches never see it half-built. */
  async replaceAll(documents: SearchDocument[]): Promise<void> {
    await this.index();
    const staging = `${this.uid}_staging`;
    // A leftover from an interrupted rebuild. Deleting a missing index logs an error in
    // Meilisearch, so check first.
    if (await this.exists(staging)) {
      await this.call(() => this.client.deleteIndexIfExists(staging));
    }
    await this.run(this.client.createIndex(staging, { primaryKey: 'id' }), true);
    const index = this.client.index<SearchDocument>(staging);
    await this.run(index.updateSettings(MEILI_SETTINGS), true);
    if (documents.length > 0) {
      await this.run(index.addDocuments(documents, { primaryKey: 'id' }), true);
    }
    await this.run(
      this.client.swapIndexes([{ indexes: [this.uid, staging], rename: false }]),
      true,
    );
    await this.call(() => this.client.deleteIndexIfExists(staging));
  }

  async count(): Promise<number> {
    const index = await this.index();
    const stats = await this.call(() => index.getStats());
    return stats.numberOfDocuments;
  }

  async search(request: SearchRequest): Promise<SearchResult> {
    const index = await this.index();
    const response = await this.call(() =>
      index.search(request.text ?? '', {
        matchingStrategy: 'all',
        filter: meiliFilter(request.filters),
        sort: meiliSort(request.sort),
        page: request.page,
        hitsPerPage: request.limit,
        facets: [
          'categoryId',
          'condition',
          'freeShipping',
          'hasDiscount',
          'price',
          ...request.facetAttributes.map((id) => `attrs.${attrField(id)}`),
        ],
      }),
    );
    const distribution = response.facetDistribution ?? {};
    const facets: FacetCounts = {
      categoryId: distribution.categoryId ?? {},
      condition: distribution.condition ?? {},
      freeShipping: distribution.freeShipping?.true ?? 0,
      hasDiscount: distribution.hasDiscount?.true ?? 0,
      attrs: Object.fromEntries(
        request.facetAttributes.map((id) => [id, distribution[`attrs.${id}`] ?? {}]),
      ),
    };
    const total = response.totalHits ?? 0;
    const price = response.facetStats?.price;
    return {
      hits: response.hits,
      total,
      facets,
      priceStats: total > 0 && price ? { min: price.min, max: price.max } : null,
    };
  }

  async countPriceRanges(request: SearchRequest, ranges: PriceRange[]): Promise<number[]> {
    if (ranges.length === 0) return [];
    await this.index();
    const response = await this.call(() =>
      this.client.multiSearch({
        queries: ranges.map((range) => ({
          indexUid: this.uid,
          q: request.text ?? '',
          matchingStrategy: 'all' as const,
          filter: meiliFilter(request.filters, range),
          page: 1,
          hitsPerPage: 0,
        })),
      }),
    );
    return response.results.map((result) => result.totalHits ?? 0);
  }

  async suggest(text: string, limit: number): Promise<string[]> {
    const index = await this.index();
    // Ask for more than needed: listings in different colours often share a title.
    const response = await this.call(() =>
      index.search(text, {
        limit: limit * 3,
        matchingStrategy: 'all',
        attributesToRetrieve: ['title'],
      }),
    );
    return [...new Set(response.hits.map((hit) => hit.title))].slice(0, limit);
  }

  /** The live index, created with its settings on first use. */
  private async index(): Promise<Index<SearchDocument>> {
    this.ready ??= this.ensureIndex().catch((error: unknown) => {
      this.ready = undefined; // retry on the next call
      throw error;
    });
    await this.ready;
    return this.client.index<SearchDocument>(this.uid);
  }

  private async exists(uid: string): Promise<boolean> {
    try {
      await this.client.index(uid).getRawInfo();
      return true;
    } catch (error) {
      if (error instanceof MeilisearchApiError && error.cause?.code === 'index_not_found') {
        return false;
      }
      throw this.unavailable(error);
    }
  }

  private async ensureIndex(): Promise<void> {
    if (!(await this.exists(this.uid))) {
      await this.run(this.client.createIndex(this.uid, { primaryKey: 'id' }), true);
    }
    // Settings updates are idempotent: an unchanged setting costs nothing.
    await this.run(this.client.index(this.uid).updateSettings(MEILI_SETTINGS), true);
  }

  /** Enqueues a write; with `wait`, also waits for it and fails if Meilisearch rejected it. */
  private async run(task: EnqueuedTaskPromise, wait = false): Promise<void> {
    await this.call(() => task);
    if (!wait) return;
    const done = await this.call(() => task.waitTask({ timeout: TASK_TIMEOUT_MS }));
    if (done.status !== 'succeeded') {
      throw new Error(`Meilisearch task ${done.type} ${done.status}: ${done.error?.message ?? ''}`);
    }
  }

  private async call<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  private unavailable(error: unknown): unknown {
    if (error instanceof DomainProblem) return error;
    this.logger.warn(`Meilisearch failed: ${String(error)}`);
    return new DomainProblem(
      HttpStatus.SERVICE_UNAVAILABLE,
      'search_unavailable',
      'The search engine did not answer. Try again in a moment.',
    );
  }
}
