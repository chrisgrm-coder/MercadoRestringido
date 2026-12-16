import { randomUUID } from 'node:crypto';
import {
  buyNow,
  createListing,
  payPurchase,
  signUp,
  startTestApp,
  type TestContext,
  type TestUser,
} from './helpers.js';

let ctx: TestContext;
let buyer: TestUser;
let shoesId: string;
let plainId: string;

const variationOf = async (listingId: string, color: string, size: string) => {
  const rows = await ctx.prisma.listingVariation.findMany({ where: { listingId } });
  return rows.find((row) => {
    const parts = row.combination as { attributeId: string; value: string }[];
    return parts.some((p) => p.value === color) && parts.some((p) => p.value === size);
  })!;
};

const listingStock = async (id: string) =>
  (await ctx.prisma.listing.findUniqueOrThrow({ where: { id } })).availableQuantity;

beforeAll(async () => {
  ctx = await startTestApp();
  await ctx.prisma.attribute.createMany({
    data: [
      { id: 'pd_material', name: 'Material' },
      { id: 'pd_color', name: 'Color' },
      { id: 'pd_size', name: 'Talla' },
    ],
  });
  await ctx.prisma.category.create({ data: { id: 'pd-root', name: 'Calzado' } });
  await ctx.prisma.category.create({
    data: {
      id: 'pd-shoes',
      name: 'Tenis',
      parentId: 'pd-root',
      attributes: {
        create: [
          { attributeId: 'pd_material', position: 0 },
          { attributeId: 'pd_color', position: 1, isVariation: true },
          { attributeId: 'pd_size', position: 2, isVariation: true },
        ],
      },
    },
  });
  const seller = await signUp(ctx, { verified: true, name: 'Product Seller' });
  buyer = await signUp(ctx, { verified: true, name: 'Product Buyer' });
  shoesId = await createListing(ctx, seller.id, {
    title: 'Tenis Aurora',
    categoryId: 'pd-shoes',
    listingType: 'premium',
    priceMinor: 25_000_000n,
    originalPriceMinor: 30_000_000n,
    attributes: { pd_material: 'Lona' },
    variations: [
      { combination: { pd_color: 'Negro', pd_size: '40' }, stock: 2, pictureUrl: '/negro.svg' },
      { combination: { pd_color: 'Negro', pd_size: '41' }, stock: 0 },
      { combination: { pd_color: 'Blanco', pd_size: '41' }, stock: 3 },
    ],
  });
  plainId = await createListing(ctx, seller.id, { title: 'Morral simple' });
});

afterAll(async () => {
  await ctx?.app.close();
});

describe('GET /v1/listings/:id', () => {
  it(
    'shows specifications, variations, Premium installments and the discount',
    {
      meta: {
        validates:
          'La página del producto muestra características, variantes, descuento, envío gratis y cuotas.',
      },
    },
    async () => {
      const res = await ctx.http.inject({ method: 'GET', url: `/api/v1/listings/${shoesId}` });
      expect(res.statusCode).toBe(200);
      const detail = res.json();
      expect(detail).toMatchObject({
        availableQuantity: 5,
        originalPrice: { amount: '30000000' },
        discountPercent: 17,
        freeShipping: true,
        attributes: [{ id: 'pd_material', name: 'Material', value: 'Lona' }],
        variationAttributes: [
          { id: 'pd_color', name: 'Color', values: ['Negro', 'Blanco'] },
          { id: 'pd_size', name: 'Talla', values: ['40', '41'] },
        ],
        listingType: 'premium',
        // COP 250,000: 6 interest-free installments of 41,666.67.
        installments: { count: 6, amount: { amount: '4166700', currency: 'COP' } },
      });
      expect(detail.variations).toHaveLength(3);
      expect(detail.variations[0]).toMatchObject({
        availableQuantity: 2,
        pictureUrl: '/negro.svg',
      });
    },
  );

  it(
    'has no variations or installments for a cheap single item',
    { meta: { validates: 'Un producto sencillo y barato no muestra variantes ni cuotas.' } },
    async () => {
      const res = await ctx.http.inject({ method: 'GET', url: `/api/v1/listings/${plainId}` });
      expect(res.json()).toMatchObject({
        variations: [],
        variationAttributes: [],
        installments: null,
      });
    },
  );
});

describe('buying a variation', () => {
  const order = (listing: { listingId: string; variationId?: string; quantity?: number }) =>
    buyNow(ctx, buyer, listing);
  const pay = (purchaseId: string, holder: string) => payPurchase(ctx, buyer, purchaseId, holder);

  it(
    'asks which variation, and rejects one from another listing',
    {
      meta: {
        validates:
          'Para comprar un producto con variantes hay que elegir una, y debe ser de ese mismo producto.',
      },
    },
    async () => {
      const missing = await order({ listingId: shoesId });
      expect(missing.statusCode).toBe(422);
      expect(missing.json().code).toBe('variation_required');

      const foreign = await order({ listingId: plainId, variationId: randomUUID() });
      expect(foreign.statusCode).toBe(404);
      expect(foreign.json().code).toBe('variation_not_found');
    },
  );

  it(
    'quotes the chosen variation with its label and picture',
    {
      meta: {
        validates: 'El resumen de compra muestra la variante elegida, con su foto y su stock.',
      },
    },
    async () => {
      const negro40 = await variationOf(shoesId, 'Negro', '40');
      const res = await ctx.http.inject({
        method: 'GET',
        url: `/api/v1/checkout/quote?listingId=${shoesId}&variationId=${negro40.id}&quantity=2`,
        headers: { cookie: buyer.cookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        variationId: negro40.id,
        variationLabel: 'Color: Negro · Talla: 40',
        availableQuantity: 2,
        pictureUrl: '/negro.svg',
      });
    },
  );

  it(
    'cannot take more than the variation has, even if the listing has more',
    {
      meta: {
        validates:
          'No se puede comprar una variante agotada, aunque otras del mismo producto tengan stock.',
      },
    },
    async () => {
      const negro41 = await variationOf(shoesId, 'Negro', '41');
      const res = await order({ listingId: shoesId, variationId: negro41.id });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('out_of_stock');
      expect(await listingStock(shoesId)).toBe(5);
    },
  );

  it(
    'moves the stock of the variation and the listing together',
    {
      meta: {
        validates:
          'Al vender una variante baja su stock y el total del producto; si el pago se rechaza, la reserva se mantiene.',
      },
    },
    async () => {
      const blanco = await variationOf(shoesId, 'Blanco', '41');
      const placed = await order({ listingId: shoesId, variationId: blanco.id, quantity: 2 });
      expect(placed.statusCode).toBe(201);
      expect(placed.json().packs[0].orders[0].variationLabel).toBe('Color: Blanco · Talla: 41');
      expect((await variationOf(shoesId, 'Blanco', '41')).availableQuantity).toBe(1);
      expect(await listingStock(shoesId)).toBe(3);

      // A rejected payment keeps both reserved; the retry is approved and the sale counts.
      const purchaseId = placed.json().id as string;
      expect((await pay(purchaseId, 'OTHE')).json().purchaseStatus).toBe('payment_rejected');
      expect((await variationOf(shoesId, 'Blanco', '41')).availableQuantity).toBe(1);
      expect(await listingStock(shoesId)).toBe(3);

      expect((await pay(purchaseId, 'APRO')).json().purchaseStatus).toBe('paid');
      const sold = await variationOf(shoesId, 'Blanco', '41');
      expect(sold).toMatchObject({ availableQuantity: 1, soldQuantity: 2 });
      expect(await listingStock(shoesId)).toBe(3);
    },
  );
});
