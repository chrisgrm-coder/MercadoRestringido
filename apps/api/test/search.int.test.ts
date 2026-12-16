import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
  buyNow,
  createListing,
  signUp,
  startTestApp,
  type TestContext,
  waitFor,
} from './helpers.js';

let ctx: TestContext;
const ids: Record<'running' | 'urban' | 'classic' | 'backpack', string> = {} as never;

interface Page {
  total: number;
  items: { id: string; title: string; freeShipping: boolean; discountPercent: number | null }[];
  facets: { kind: string; id: string; values: { value: string; label: string; count: number }[] }[];
  priceRanges: { min: number | null; max: number | null; count: number }[];
  appliedFilters: { param: string; value: string; label: string | null }[];
}

async function search(query: string): Promise<Page> {
  const res = await ctx.http.inject({ method: 'GET', url: `/api/v1/listings?${query}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}

const facet = (page: Page, id: string) => page.facets.find((f) => f.id === id);
const values = (page: Page, id: string) =>
  Object.fromEntries((facet(page, id)?.values ?? []).map((v) => [v.value, v.count]));

beforeAll(async () => {
  ctx = await startTestApp();
  const db = ctx.prisma;
  await db.attribute.createMany({
    data: [
      { id: 'tst_brand', name: 'Marca' },
      { id: 'tst_size', name: 'Talla' },
    ],
  });
  await db.category.create({ data: { id: 'srch-root', name: 'Deportes' } });
  await db.category.create({
    data: {
      id: 'srch-shoes',
      name: 'Tenis',
      parentId: 'srch-root',
      attributes: {
        create: [
          { attributeId: 'tst_brand', filterable: true, position: 0 },
          { attributeId: 'tst_size', filterable: true, position: 1 },
        ],
      },
    },
  });
  await db.category.create({
    data: {
      id: 'srch-bags',
      name: 'Morrales',
      parentId: 'srch-root',
      attributes: { create: [{ attributeId: 'tst_brand', filterable: true }] },
    },
  });

  const seller = await signUp(ctx, { verified: true, name: 'Search Seller' });
  // Free shipping starts at COP 79,900.
  ids.running = await createListing(ctx, seller.id, {
    title: 'Tenis Running Aurora',
    categoryId: 'srch-shoes',
    priceMinor: 15_000_000n,
    attributes: { tst_brand: 'Aurora', tst_size: '40' },
  });
  ids.urban = await createListing(ctx, seller.id, {
    title: 'Tenis Urbanos Brisa',
    categoryId: 'srch-shoes',
    priceMinor: 6_000_000n,
    originalPriceMinor: 8_000_000n,
    attributes: { tst_brand: 'Brisa', tst_size: '41' },
  });
  ids.classic = await createListing(ctx, seller.id, {
    title: 'Tenis Clásicos Brisa',
    categoryId: 'srch-shoes',
    condition: 'used',
    priceMinor: 3_000_000n,
    attributes: { tst_brand: 'Brisa', tst_size: '41' },
  });
  ids.backpack = await createListing(ctx, seller.id, {
    title: 'Morral Aurora',
    categoryId: 'srch-bags',
    priceMinor: 9_000_000n,
    stock: 3,
    attributes: { tst_brand: 'Aurora' },
  });
});

afterAll(async () => {
  await ctx?.app.close();
});

describe('GET /v1/listings', () => {
  it(
    'browses a root category with facets, price ranges and the applied filter',
    {
      meta: {
        validates:
          'Al entrar a una categoría se ven sus productos con los filtros disponibles y cuántos hay en cada uno.',
      },
    },
    async () => {
      const page = await search('category=srch-root');
      expect(page.total).toBe(4);
      expect(facet(page, 'category')?.values).toEqual([
        { value: 'srch-shoes', label: 'Tenis', count: 3 },
        { value: 'srch-bags', label: 'Morrales', count: 1 },
      ]);
      expect(values(page, 'condition')).toEqual({ new: 3, used: 1 });
      expect(values(page, 'shipping')).toEqual({ free: 2 });
      expect(values(page, 'discount')).toEqual({ '1': 1 });
      // A root offers the filterable attributes of its leaves.
      expect(values(page, 'tst_brand')).toEqual({ Aurora: 2, Brisa: 2 });
      expect(values(page, 'tst_size')).toEqual({ '41': 2, '40': 1 });
      expect(page.priceRanges.length).toBeGreaterThan(0);
      expect(page.priceRanges.every((range) => range.count > 0)).toBe(true);
      expect(page.appliedFilters).toEqual([
        { param: 'category', value: 'srch-root', label: 'Deportes' },
      ]);
    },
  );

  it(
    'narrows by leaf, attribute and condition; applied filters leave the sidebar',
    {
      meta: {
        validates:
          'Al combinar filtros se reducen los resultados, y los ya aplicados dejan de ofrecerse.',
      },
    },
    async () => {
      const page = await search('category=srch-shoes&attr=tst_brand:Brisa&condition=used');
      expect(page.items.map((i) => i.id)).toEqual([ids.classic]);
      expect(facet(page, 'category')).toBeUndefined();
      expect(facet(page, 'condition')).toBeUndefined();
      expect(facet(page, 'tst_brand')).toBeUndefined();
      expect(values(page, 'tst_size')).toEqual({ '41': 1 });
      expect(page.appliedFilters).toEqual([
        { param: 'category', value: 'srch-shoes', label: 'Tenis' },
        { param: 'condition', value: 'used', label: null },
        { param: 'attr', value: 'tst_brand:Brisa', label: 'Brisa' },
      ]);
    },
  );

  it(
    'searches text and sorts by price with the price facts of each card',
    {
      meta: {
        validates:
          'Se puede buscar por texto y ordenar por precio, y cada resultado muestra envío gratis y descuento.',
      },
    },
    async () => {
      const page = await search('q=aurora&sort=price_asc');
      expect(page.items.map((i) => i.title)).toEqual(['Morral Aurora', 'Tenis Running Aurora']);
      expect(page.items.every((i) => i.freeShipping)).toBe(true);
      const urban = await search('q=urbanos');
      expect(urban.items[0]).toMatchObject({ id: ids.urban, discountPercent: 25 });
    },
  );

  it(
    'filters by price range, shipping and discount',
    {
      meta: {
        validates: 'Se puede filtrar por rango de precio, envío gratis y productos con descuento.',
      },
    },
    async () => {
      const range = await search('category=srch-root&priceMin=50000&priceMax=100000');
      expect(range.items.map((i) => i.id).sort()).toEqual([ids.urban, ids.backpack].sort());
      expect(range.priceRanges).toEqual([]);
      expect(range.appliedFilters).toContainEqual({
        param: 'price',
        value: '50000-100000',
        label: null,
      });
      expect((await search('category=srch-root&shipping=free')).total).toBe(2);
      expect((await search('category=srch-root&discount=1')).total).toBe(1);
    },
  );

  it(
    'rejects malformed filters with 422',
    {
      meta: {
        validates: 'Un filtro mal escrito en la dirección web se rechaza con un error claro.',
      },
    },
    async () => {
      const res = await ctx.http.inject({ method: 'GET', url: '/api/v1/listings?attr=nocolon' });
      expect(res.statusCode).toBe(422);
    },
  );
});

describe('GET /v1/search/suggestions', () => {
  it(
    'suggests titles while typing',
    { meta: { validates: 'El buscador sugiere productos mientras la persona escribe.' } },
    async () => {
      const res = await ctx.http.inject({
        method: 'GET',
        url: '/api/v1/search/suggestions?q=tenis%20bri',
      });
      expect(res.statusCode).toBe(200);
      expect(
        res
          .json()
          .items.map((i: { text: string }) => i.text)
          .sort(),
      ).toEqual(['Tenis Clásicos Brisa', 'Tenis Urbanos Brisa']);
    },
  );

  it(
    'needs at least two characters',
    { meta: { validates: 'Las sugerencias aparecen solo a partir de dos letras.' } },
    async () => {
      const res = await ctx.http.inject({ method: 'GET', url: '/api/v1/search/suggestions?q=t' });
      expect(res.statusCode).toBe(422);
    },
  );
});

describe('index maintenance', () => {
  it(
    'reflects stock changes through catalog.listing_changed',
    {
      timeout: 30_000,
      meta: { validates: 'Después de una compra, la búsqueda muestra el stock actualizado.' },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true, name: 'Search Buyer' });
      const order = await buyNow(ctx, buyer, { listingId: ids.backpack, quantity: 2 });
      expect(order.statusCode, order.body).toBe(201);

      await ctx.app.get(OutboxRelay).relayBatch();
      // Delivery is asynchronous and retried with backoff, so allow more than one retry.
      await waitFor(async () => {
        const res = await ctx.http.inject({ method: 'GET', url: '/api/v1/listings?q=morral' });
        const item = res.json().items[0] as { availableQuantity: number } | undefined;
        return item?.availableQuantity === 1 ? true : undefined;
      }, 25_000);
    },
  );

  it(
    'drops listings that stop being active on a rebuild (dev tool)',
    {
      meta: {
        validates: 'Al reconstruir el buscador, las publicaciones pausadas dejan de aparecer.',
      },
    },
    async () => {
      await ctx.prisma.listing.update({ where: { id: ids.running }, data: { status: 'paused' } });
      const res = await ctx.http.inject({ method: 'POST', url: '/api/v1/search/reindex' });
      expect(res.statusCode).toBe(200);
      expect((await search('q=running')).total).toBe(0);
    },
  );
});
