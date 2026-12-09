import { Injectable } from '@nestjs/common';
import { Prisma } from '@mr/db';
import type { ListingSort } from '@mr/contracts';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { type SearchDocument, normalizeText } from '../application/search-document.js';
import {
  type PriceRange,
  SearchIndex,
  type SearchRequest,
  type SearchResult,
} from '../application/search-index.js';

const ORDER_BY: Record<ListingSort, Prisma.Sql> = {
  relevance: Prisma.sql`exposure DESC, sold_quantity DESC, listed_at DESC, id ASC`,
  price_asc: Prisma.sql`price ASC, id ASC`,
  price_desc: Prisma.sql`price DESC, id ASC`,
  newest: Prisma.sql`listed_at DESC, id ASC`,
};

/** Words of a text, lowercase and accent-free: "Tenis-Running Nová" -> ["tenis", "running", "nova"]. */
export function searchWords(text: string): string[] {
  return normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** The text a listing is found by: title, brand and category names. */
export function searchableText(doc: SearchDocument): string {
  return searchWords([doc.title, doc.brand ?? '', ...doc.categoryNames].join(' ')).join(' ');
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Search on PostgreSQL, for machines without Meilisearch. No typo tolerance: every word of the
 * query must start a word of the listing ("zapa" finds "zapatillas"). Writes are synchronous.
 */
@Injectable()
export class PostgresSearchIndex extends SearchIndex {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  private get db() {
    return this.prisma.client;
  }

  async upsert(documents: SearchDocument[]): Promise<void> {
    if (documents.length === 0) return;
    await this.db.$transaction(
      documents.map((doc) => {
        const row = toRow(doc);
        return this.db.searchListingDocument.upsert({
          where: { id: doc.id },
          create: row,
          update: row,
        });
      }),
    );
  }

  async remove(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db.searchListingDocument.deleteMany({ where: { id: { in: ids } } });
  }

  async replaceAll(documents: SearchDocument[]): Promise<void> {
    await this.db.$transaction([
      this.db.searchListingDocument.deleteMany(),
      this.db.searchListingDocument.createMany({ data: documents.map(toRow) }),
    ]);
  }

  count(): Promise<number> {
    return this.db.searchListingDocument.count();
  }

  async search(request: SearchRequest): Promise<SearchResult> {
    const where = this.where(request);
    const from = Prisma.sql`FROM search.listing_documents WHERE ${where}`;
    const [hits, [stats], categories, conditions, attrs] = await Promise.all([
      this.db.$queryRaw<{ document: SearchDocument }[]>`
        SELECT document ${from}
        ORDER BY ${ORDER_BY[request.sort]}
        LIMIT ${request.limit} OFFSET ${(request.page - 1) * request.limit}`,
      this.db.$queryRaw<
        {
          total: number;
          min: number | null;
          max: number | null;
          free_shipping: number;
          has_discount: number;
        }[]
      >`
        SELECT count(*)::int AS total, min(price) AS min, max(price) AS max,
               (count(*) FILTER (WHERE free_shipping))::int AS free_shipping,
               (count(*) FILTER (WHERE has_discount))::int AS has_discount
        ${from}`,
      this.db.$queryRaw<{ value: string; count: number }[]>`
        SELECT category_ids[1] AS value, count(*)::int AS count ${from} GROUP BY 1`,
      this.db.$queryRaw<{ value: string; count: number }[]>`
        SELECT condition AS value, count(*)::int AS count ${from} GROUP BY 1`,
      request.facetAttributes.length === 0
        ? Promise.resolve([])
        : this.db.$queryRaw<{ id: string; value: string; count: number }[]>`
            SELECT attr.key AS id, val AS value, count(*)::int AS count
            FROM search.listing_documents
            CROSS JOIN LATERAL jsonb_each(attrs) AS attr
            CROSS JOIN LATERAL jsonb_array_elements_text(attr.value) AS val
            WHERE ${where} AND attr.key = ANY(${request.facetAttributes}::text[])
            GROUP BY 1, 2`,
    ]);

    const attrCounts: Record<string, Record<string, number>> = Object.fromEntries(
      request.facetAttributes.map((id) => [id, {}]),
    );
    for (const row of attrs) attrCounts[row.id]![row.value] = row.count;
    const total = stats?.total ?? 0;
    return {
      hits: hits.map((row) => row.document),
      total,
      facets: {
        categoryId: Object.fromEntries(categories.map((row) => [row.value, row.count])),
        condition: Object.fromEntries(conditions.map((row) => [row.value, row.count])),
        freeShipping: stats?.free_shipping ?? 0,
        hasDiscount: stats?.has_discount ?? 0,
        attrs: attrCounts,
      },
      priceStats:
        total > 0 && stats?.min != null && stats.max != null
          ? { min: stats.min, max: stats.max }
          : null,
    };
  }

  async countPriceRanges(request: SearchRequest, ranges: PriceRange[]): Promise<number[]> {
    if (ranges.length === 0) return [];
    const counts = ranges.map(
      (range, i) =>
        Prisma.sql`(count(*) FILTER (WHERE ${priceRange(range)}))::int AS ${Prisma.raw(`r${i}`)}`,
    );
    const [row] = await this.db.$queryRaw<Record<string, number>[]>`
      SELECT ${Prisma.join(counts)} FROM search.listing_documents WHERE ${this.where(request)}`;
    return ranges.map((_, i) => row?.[`r${i}`] ?? 0);
  }

  async suggest(text: string, limit: number): Promise<string[]> {
    const words = searchWords(text);
    if (words.length === 0) return [];
    const rows = await this.db.$queryRaw<{ title: string }[]>`
      SELECT document->>'title' AS title FROM search.listing_documents
      WHERE ${Prisma.join(words.map(wordMatch), ' AND ')}
      ORDER BY sold_quantity DESC, listed_at DESC
      LIMIT ${limit * 3}`;
    return [...new Set(rows.map((row) => row.title))].slice(0, limit);
  }

  /** The request's text and filters as one SQL condition. */
  private where(request: SearchRequest): Prisma.Sql {
    const { filters } = request;
    const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];
    for (const word of searchWords(request.text ?? '')) parts.push(wordMatch(word));
    if (filters.categoryId !== undefined) {
      parts.push(Prisma.sql`category_ids @> ARRAY[${filters.categoryId}]::text[]`);
    }
    // No column of its own: only recommendations filter by seller, on a small local catalog.
    if (filters.sellerId !== undefined) {
      parts.push(Prisma.sql`document->>'sellerId' = ${filters.sellerId}`);
    }
    if (filters.priceMin !== undefined) parts.push(Prisma.sql`price >= ${filters.priceMin}`);
    if (filters.priceMax !== undefined) parts.push(Prisma.sql`price <= ${filters.priceMax}`);
    if (filters.condition !== undefined) parts.push(Prisma.sql`condition = ${filters.condition}`);
    if (filters.freeShipping) parts.push(Prisma.sql`free_shipping`);
    if (filters.discount) parts.push(Prisma.sql`has_discount`);
    for (const { id, value } of filters.attrs) {
      parts.push(Prisma.sql`attrs @> ${JSON.stringify({ [id]: [value] })}::jsonb`);
    }
    return Prisma.join(parts, ' AND ');
  }
}

/** The word starts a word of the listing's search text. */
function wordMatch(word: string): Prisma.Sql {
  return Prisma.sql`(' ' || search_text) LIKE ${`% ${escapeLike(word)}%`}`;
}

function priceRange(range: PriceRange): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (range.min !== null) parts.push(Prisma.sql`price >= ${range.min}`);
  if (range.max !== null) parts.push(Prisma.sql`price <= ${range.max}`);
  return Prisma.join(parts, ' AND ');
}

function toRow(doc: SearchDocument): Prisma.SearchListingDocumentCreateInput {
  return {
    id: doc.id,
    searchText: searchableText(doc),
    categoryIds: doc.categoryIds,
    price: doc.price,
    condition: doc.condition,
    freeShipping: doc.freeShipping,
    hasDiscount: doc.hasDiscount,
    soldQuantity: doc.soldQuantity,
    exposure: doc.exposure,
    listedAt: new Date(doc.listedAt),
    attrs: doc.attrs,
    document: doc as unknown as Prisma.InputJsonValue,
  };
}
