import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import type { SearchDocument } from '../src/modules/search/application/search-document.js';
import type { SearchIndex, SearchRequest } from '../src/modules/search/application/search-index.js';
import { MeilisearchSearchIndex } from '../src/modules/search/infrastructure/meilisearch.search-index.js';
import { PostgresSearchIndex } from '../src/modules/search/infrastructure/postgres.search-index.js';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';

/** The same contract, run against every SearchIndex adapter. */

let seq = 0;
function doc(overrides: Partial<SearchDocument> & Pick<SearchDocument, 'title'>): SearchDocument {
  seq++;
  const price = overrides.price ?? 50_000;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    sellerId: 'seller-shoes',
    categoryId: 'tenis',
    categoryIds: ['tenis', 'moda'],
    categoryNames: ['Tenis', 'Moda'],
    brand: null,
    price,
    priceMinor: String(price * 100),
    originalPriceMinor: null,
    currency: 'COP',
    discountPercent: null,
    hasDiscount: false,
    freeShipping: false,
    condition: 'new',
    availableQuantity: 5,
    soldQuantity: 0,
    exposure: 1,
    listedAt: Date.UTC(2026, 0, seq),
    pictureUrl: null,
    attrs: {},
    ...overrides,
  };
}

const DOCS: SearchDocument[] = [
  doc({
    title: 'Tenis Running Nova',
    brand: 'Nova',
    price: 120_000,
    soldQuantity: 30,
    freeShipping: true,
    attrs: { brand: ['Nova'], size: ['40', '41'] },
  }),
  doc({
    title: 'Tenis Urbanos Kora',
    brand: 'Kora',
    price: 80_000,
    soldQuantity: 10,
    hasDiscount: true,
    discountPercent: 20,
    attrs: { brand: ['Kora'], size: ['41'] },
  }),
  doc({
    title: 'Tenis Niño Kora usados',
    brand: 'Kora',
    exposure: 2, // Premium
    price: 30_000,
    condition: 'used',
    attrs: { brand: ['Kora'], size: ['32'] },
  }),
  doc({
    title: 'Teléfono Nova X',
    brand: 'Nova',
    price: 900_000,
    soldQuantity: 50,
    categoryId: 'celulares',
    categoryIds: ['celulares', 'tecnologia'],
    categoryNames: ['Celulares', 'Tecnología'],
    sellerId: 'seller-phones',
    freeShipping: true,
    attrs: { brand: ['Nova'] },
  }),
];

function request(overrides: Partial<SearchRequest> = {}): SearchRequest {
  return {
    filters: { attrs: [] },
    sort: 'relevance',
    page: 1,
    limit: 24,
    facetAttributes: [],
    ...overrides,
  };
}

const titles = (hits: SearchDocument[]) => hits.map((hit) => hit.title);

function contract(
  name: string,
  create: () => Promise<{ index: SearchIndex; close(): Promise<void> }>,
) {
  describe(name, () => {
    let index: SearchIndex;
    let close: () => Promise<void>;

    beforeAll(async () => {
      ({ index, close } = await create());
      await index.replaceAll(DOCS);
    });
    afterAll(() => close());

    it(
      'indexes every document',
      {
        meta: {
          validates: 'Todos los productos enviados al buscador quedan disponibles para buscar.',
        },
      },
      async () => {
        expect(await index.count()).toBe(DOCS.length);
      },
    );

    it(
      'browses by relevance (Premium, then best sellers) without text',
      {
        meta: {
          validates:
            'Sin texto de búsqueda, aparecen primero las publicaciones Premium y luego las más vendidas.',
        },
      },
      async () => {
        const result = await index.search(request());
        expect(result.total).toBe(4);
        expect(titles(result.hits)).toEqual([
          'Tenis Niño Kora usados',
          'Teléfono Nova X',
          'Tenis Running Nova',
          'Tenis Urbanos Kora',
        ]);
      },
    );

    it(
      'matches words without accents, by prefix, and brand names',
      {
        meta: {
          validates:
            'Se encuentran productos escribiendo sin tildes, con palabras incompletas, por marca o por categoría.',
        },
      },
      async () => {
        expect(titles((await index.search(request({ text: 'telefono' }))).hits)).toEqual([
          'Teléfono Nova X',
        ]);
        expect((await index.search(request({ text: 'kora teni' }))).total).toBe(2);
        expect((await index.search(request({ text: 'celulares' }))).total).toBe(1);
      },
    );

    it(
      'filters by root category, seller, price, condition, shipping, discount and attribute',
      {
        meta: {
          validates:
            'Los filtros de categoría, vendedor, precio, estado, envío gratis, descuento y características dan los productos correctos.',
        },
      },
      async () => {
        const search = (filters: Partial<SearchRequest['filters']>) =>
          index.search(request({ filters: { attrs: [], ...filters } }));
        expect((await search({ categoryId: 'moda' })).total).toBe(3);
        expect(titles((await search({ sellerId: 'seller-phones' })).hits)).toEqual([
          'Teléfono Nova X',
        ]);
        expect((await search({ priceMin: 80_000, priceMax: 120_000 })).total).toBe(2);
        expect((await search({ condition: 'used' })).total).toBe(1);
        expect((await search({ freeShipping: true })).total).toBe(2);
        expect((await search({ discount: true })).total).toBe(1);
        expect((await search({ attrs: [{ id: 'size', value: '41' }] })).total).toBe(2);
        expect(
          (
            await search({
              attrs: [
                { id: 'size', value: '41' },
                { id: 'brand', value: 'Nova' },
              ],
            })
          ).total,
        ).toBe(1);
      },
    );

    it(
      'sorts by price or newest and returns the requested page',
      {
        meta: {
          validates:
            'Los resultados se ordenan por precio o por más reciente y se reparten bien en páginas.',
        },
      },
      async () => {
        const cheap = await index.search(request({ sort: 'price_asc', limit: 2 }));
        expect(cheap.total).toBe(4);
        expect(titles(cheap.hits)).toEqual(['Tenis Niño Kora usados', 'Tenis Urbanos Kora']);
        const second = await index.search(request({ sort: 'price_asc', limit: 2, page: 2 }));
        expect(titles(second.hits)).toEqual(['Tenis Running Nova', 'Teléfono Nova X']);
        const newest = await index.search(request({ sort: 'newest', limit: 1 }));
        expect(titles(newest.hits)).toEqual(['Teléfono Nova X']);
      },
    );

    it(
      'counts facets and price stats for the filtered result',
      {
        meta: {
          validates: 'Cada filtro muestra cuántos productos hay, según lo que ya se filtró.',
        },
      },
      async () => {
        const result = await index.search(
          request({
            filters: { categoryId: 'moda', attrs: [] },
            facetAttributes: ['brand', 'size'],
          }),
        );
        expect(result.facets.categoryId).toEqual({ tenis: 3 });
        expect(result.facets.condition).toEqual({ new: 2, used: 1 });
        expect(result.facets.freeShipping).toBe(1);
        expect(result.facets.hasDiscount).toBe(1);
        expect(result.facets.attrs).toEqual({
          brand: { Nova: 1, Kora: 2 },
          size: { '40': 1, '41': 2, '32': 1 },
        });
        expect(result.priceStats).toEqual({ min: 30_000, max: 120_000 });
      },
    );

    it(
      'has no price stats without results',
      {
        meta: {
          validates: 'Si la búsqueda no encuentra nada, no se calcula un precio mínimo ni máximo.',
        },
      },
      async () => {
        const result = await index.search(request({ text: 'inexistente' }));
        expect(result.total).toBe(0);
        expect(result.priceStats).toBeNull();
      },
    );

    it(
      'counts results per price range (inclusive bounds)',
      {
        meta: {
          validates:
            'Cada rango de precio muestra cuántos productos contiene, incluidos los que cuestan justo el límite.',
        },
      },
      async () => {
        expect(
          await index.countPriceRanges(request(), [
            { min: null, max: 80_000 },
            { min: 80_000, max: 200_000 },
            { min: 200_000, max: null },
          ]),
        ).toEqual([2, 2, 1]);
      },
    );

    it(
      'suggests titles that match the words typed so far',
      {
        meta: { validates: 'Mientras se escribe, se sugieren títulos de productos que coinciden.' },
      },
      async () => {
        expect(await index.suggest('tenis kor', 5)).toEqual(
          expect.arrayContaining(['Tenis Urbanos Kora', 'Tenis Niño Kora usados']),
        );
      },
    );

    it(
      'finds updated documents by their new title and drops removed ones',
      {
        meta: {
          validates:
            'Los cambios de un producto se reflejan en la búsqueda, y los eliminados dejan de aparecer.',
        },
      },
      async () => {
        const [first] = DOCS;
        await index.upsert([{ ...first!, title: 'Tenis Trail Nova' }], { wait: true });
        expect(titles((await index.search(request({ text: 'trail' }))).hits)).toEqual([
          'Tenis Trail Nova',
        ]);
        await index.remove([first!.id], { wait: true });
        expect(await index.count()).toBe(DOCS.length - 1);
      },
    );
  });
}

contract('PostgresSearchIndex', async () => {
  const prisma = new PrismaService(parseEnv());
  return { index: new PostgresSearchIndex(prisma), close: () => prisma.onModuleDestroy() };
});

const env = parseEnv();
const meiliUp = await fetch(new URL('/health', env.MEILI_URL), {
  signal: AbortSignal.timeout(1_000),
})
  .then((res) => res.ok)
  .catch(() => false);

describe.skipIf(!meiliUp)('with Meilisearch running', () => {
  contract('MeilisearchSearchIndex', async () => {
    const index = new MeilisearchSearchIndex({ ...env, SEARCH_INDEX: 'listings_contract_test' });
    return { index, close: async () => {} };
  });
});
