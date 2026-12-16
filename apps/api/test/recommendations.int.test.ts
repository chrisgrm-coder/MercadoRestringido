import { createListing, signUp, startTestApp, type TestContext } from './helpers.js';

let ctx: TestContext;
const ids: Record<
  | 'base'
  | 'sameSellerOtherLeaf'
  | 'sameSellerSameLeaf'
  | 'soldOut'
  | 'otherSellerLeaf'
  | 'otherSellerRoot',
  string
> = {} as never;

interface Recommendations {
  fromSeller: { id: string; title: string }[];
  related: { id: string; title: string }[];
}

async function recommendations(listingId: string) {
  return ctx.http.inject({
    method: 'GET',
    url: `/api/v1/listings/${listingId}/recommendations`,
  });
}

beforeAll(async () => {
  ctx = await startTestApp();
  await ctx.prisma.category.create({ data: { id: 'rec-root', name: 'Hogar' } });
  await ctx.prisma.category.createMany({
    data: [
      { id: 'rec-kitchen', name: 'Cocina', parentId: 'rec-root' },
      { id: 'rec-decor', name: 'Decoración', parentId: 'rec-root' },
    ],
  });
  const seller = await signUp(ctx, { verified: true, name: 'Rec Seller' });
  const other = await signUp(ctx, { verified: true, name: 'Rec Other' });

  ids.base = await createListing(ctx, seller.id, { title: 'Sartén', categoryId: 'rec-kitchen' });
  ids.sameSellerOtherLeaf = await createListing(ctx, seller.id, {
    title: 'Cojín',
    categoryId: 'rec-decor',
  });
  ids.sameSellerSameLeaf = await createListing(ctx, seller.id, {
    title: 'Olla',
    categoryId: 'rec-kitchen',
  });
  ids.soldOut = await createListing(ctx, seller.id, {
    title: 'Tetera agotada',
    categoryId: 'rec-kitchen',
    stock: 0,
  });
  ids.otherSellerLeaf = await createListing(ctx, other.id, {
    title: 'Cuchillo',
    categoryId: 'rec-kitchen',
  });
  ids.otherSellerRoot = await createListing(ctx, other.id, {
    title: 'Lámpara',
    categoryId: 'rec-decor',
  });
});

afterAll(async () => {
  await ctx?.app.close();
});

describe('GET /v1/listings/:id/recommendations', () => {
  it(
    "lists the seller's other listings, then related ones from the leaf and its root",
    {
      meta: {
        validates:
          'La página del producto recomienda otros del mismo vendedor y similares, sin repetir ni incluir agotados.',
      },
    },
    async () => {
      const res = await recommendations(ids.base);
      expect(res.statusCode, res.body).toBe(200);
      const body: Recommendations = res.json();

      // Never the listing itself nor a sold-out one.
      expect(body.fromSeller.map((l) => l.id).sort()).toEqual(
        [ids.sameSellerOtherLeaf, ids.sameSellerSameLeaf].sort(),
      );
      // The seller's own kitchen item is already listed above: the leaf gives the other
      // seller's knife, and the root tops up with the lamp.
      expect(body.related.map((l) => l.id)).toEqual([ids.otherSellerLeaf, ids.otherSellerRoot]);
    },
  );

  it(
    'still answers for a paused listing',
    {
      meta: {
        validates:
          'Un producto pausado sigue mostrando recomendaciones, sin recomendarse a sí mismo.',
      },
    },
    async () => {
      await ctx.prisma.listing.update({
        where: { id: ids.sameSellerOtherLeaf },
        data: { status: 'paused' },
      });
      const res = await recommendations(ids.sameSellerOtherLeaf);
      expect(res.statusCode, res.body).toBe(200);
      // The index still holds it (no catalog event here): it must not recommend itself.
      expect(res.json<Recommendations>().fromSeller.map((l) => l.id)).not.toContain(
        ids.sameSellerOtherLeaf,
      );
    },
  );

  it(
    'answers 404 for an unknown listing',
    {
      meta: {
        validates: 'Pedir recomendaciones de un producto que no existe responde "no encontrado".',
      },
    },
    async () => {
      const unknown = await recommendations('00000000-0000-7000-8000-ffffffffffff');
      expect(unknown.statusCode).toBe(404);
      expect(unknown.json()).toMatchObject({ code: 'listing_not_found' });
      expect((await recommendations('not-a-uuid')).statusCode).toBe(404);
    },
  );
});
