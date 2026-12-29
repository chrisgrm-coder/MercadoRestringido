import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
  signUp,
  startTestApp,
  type TestContext,
  type TestUser,
  uploadPicture,
  waitFor,
} from './helpers.js';

let ctx: TestContext;
let seller: TestUser;

const cop = (major: number) => ({ amount: String(major * 100), currency: 'COP' });

beforeAll(async () => {
  ctx = await startTestApp();
  await ctx.prisma.attribute.createMany({
    data: [
      { id: 'sl_brand', name: 'Marca' },
      { id: 'sl_weight', name: 'Peso', type: 'number', unit: 'kg' },
      { id: 'sl_color', name: 'Color' },
      { id: 'sl_size', name: 'Talla' },
    ],
  });
  await ctx.prisma.category.create({ data: { id: 'sl-root', name: 'Deportes' } });
  await ctx.prisma.category.create({
    data: {
      id: 'sl-shoes',
      name: 'Tenis',
      parentId: 'sl-root',
      attributes: {
        create: [
          { attributeId: 'sl_brand', position: 0, required: true },
          { attributeId: 'sl_weight', position: 1 },
          { attributeId: 'sl_color', position: 2, isVariation: true },
          { attributeId: 'sl_size', position: 3, isVariation: true },
        ],
      },
    },
  });
  // A root-category override for Classic; Premium uses the default rule (16.5 %).
  await ctx.prisma.feeRule.deleteMany({ where: { categoryId: 'sl-root' } });
  await ctx.prisma.feeRule.create({
    data: {
      currency: 'COP',
      listingType: 'classic',
      categoryId: 'sl-root',
      rateBp: 1000,
      fixedFeeMinor: 290_000n,
      fixedFeeBelowMinor: 6_000_000n,
    },
  });
  seller = await signUp(ctx, { verified: true, name: 'Listing Seller' });
  await becomeSeller(seller);
  // Listings take only pictures their seller uploaded.
  const picture = await uploadPicture(ctx, seller);
  SHOES.pictures[0] = picture;
  PLAIN.pictures[0] = picture;
});

afterAll(async () => {
  await ctx?.app.close();
});

async function becomeSeller(user: TestUser) {
  const res = await ctx.http.inject({
    method: 'POST',
    url: '/api/v1/me/seller',
    headers: { cookie: user.cookie },
    payload: { acceptTerms: true },
  });
  expect(res.statusCode).toBe(200);
}

const call = (
  user: TestUser | null,
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  payload?: object,
) =>
  ctx.http.inject({
    method,
    url,
    headers: user ? { cookie: user.cookie } : {},
    ...(payload ? { payload } : {}),
  });

const SHOES = {
  categoryId: 'sl-shoes',
  title: 'Tenis para correr Veloz 3',
  description: 'Livianos y cómodos para trotar todos los días.',
  condition: 'new',
  listingType: 'premium',
  price: cop(180_000),
  originalPrice: cop(200_000),
  attributes: [
    { attributeId: 'sl_brand', value: 'Veloz' },
    { attributeId: 'sl_weight', value: '0,3 kg' },
  ],
  variations: [
    {
      combination: [
        { attributeId: 'sl_size', value: '40' },
        { attributeId: 'sl_color', value: 'Negro' },
      ],
      availableQuantity: 3,
    },
    {
      combination: [
        { attributeId: 'sl_color', value: 'Negro' },
        { attributeId: 'sl_size', value: '41' },
      ],
      availableQuantity: 2,
    },
  ],
  pictures: ['/api/files/test.svg'],
};

const PLAIN = {
  categoryId: 'sl-shoes',
  title: 'Medias deportivas x3 pares',
  condition: 'new',
  listingType: 'classic',
  price: cop(30_000),
  availableQuantity: 10,
  attributes: [{ attributeId: 'sl_brand', value: 'Veloz' }],
  pictures: ['/api/files/test.svg'],
};

describe('fees and category attributes (public)', () => {
  it(
    'quotes Classic (root override) and Premium (default) with installments',
    {
      meta: {
        validates:
          'Antes de publicar, el vendedor ve cuánto le cobran y cuánto recibe con Clásica y con Premium, que ofrece cuotas.',
      },
    },
    async () => {
      const res = await call(
        null,
        'GET',
        '/api/v1/listing-types?categoryId=sl-shoes&price=10000000',
      );
      expect(res.statusCode).toBe(200);
      expect(res.json().items).toEqual([
        {
          id: 'classic',
          rateBp: 1000,
          fixedFee: null,
          fee: cop(10_000),
          net: cop(90_000),
          installments: null,
        },
        {
          id: 'premium',
          rateBp: 1650,
          fixedFee: null,
          fee: cop(16_500),
          net: cop(83_500),
          installments: { count: 3, amount: { amount: '3333400', currency: 'COP' } },
        },
      ]);
      // It ships for free, so the seller is told what that may cost them.
      expect(res.json().sellerShipping).toEqual({ min: cop(9_900), max: cop(29_900) });
    },
  );

  it(
    'adds the fixed fee for cheap items and needs a leaf category',
    {
      meta: {
        validates:
          'En productos baratos la cotización incluye el costo fijo, y exige elegir una subcategoría.',
      },
    },
    async () => {
      const cheap = await call(
        null,
        'GET',
        '/api/v1/listing-types?categoryId=sl-shoes&price=5000000',
      );
      expect(cheap.json().items[0]).toMatchObject({ fixedFee: cop(2_900), fee: cop(7_900) });
      expect(cheap.json().sellerShipping).toBeNull();

      const root = await call(null, 'GET', '/api/v1/listing-types?categoryId=sl-root&price=100');
      expect(root.json().code).toBe('category_not_leaf');
      const unknown = await call(null, 'GET', '/api/v1/listing-types?categoryId=nope&price=100');
      expect(unknown.statusCode).toBe(404);
    },
  );

  it(
    'lists what the listing form asks for',
    {
      meta: {
        validates:
          'El formulario de publicar pide las características propias de cada categoría e indica cuáles son obligatorias.',
      },
    },
    async () => {
      const res = await call(null, 'GET', '/api/v1/categories/sl-shoes/attributes');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        category: { id: 'sl-shoes', name: 'Tenis' },
        path: [
          { id: 'sl-root', name: 'Deportes' },
          { id: 'sl-shoes', name: 'Tenis' },
        ],
      });
      expect(
        res
          .json()
          .items.map((a: { id: string; required: boolean; isVariation: boolean }) => [
            a.id,
            a.required,
            a.isVariation,
          ]),
      ).toEqual([
        ['sl_brand', true, false],
        ['sl_weight', false, false],
        ['sl_color', false, true],
        ['sl_size', false, true],
      ]);
    },
  );
});

describe('publishing', () => {
  it(
    'needs seller mode and a verified email',
    {
      meta: {
        validates: 'Solo quien activó el modo vendedor puede publicar y ver sus publicaciones.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const res = await call(buyer, 'POST', '/api/v1/listings', PLAIN);
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('seller_mode_required');
      expect((await call(buyer, 'GET', '/api/v1/me/listings')).json().code).toBe(
        'seller_mode_required',
      );
      expect((await call(null, 'POST', '/api/v1/listings', PLAIN)).statusCode).toBe(401);
    },
  );

  it(
    'publishes a listing with variations that shows up in search',
    {
      meta: {
        validates:
          'Un vendedor publica un producto con variantes y los compradores lo encuentran en la búsqueda.',
      },
    },
    async () => {
      const res = await call(seller, 'POST', '/api/v1/listings', SHOES);
      expect(res.statusCode).toBe(201);
      const listing = res.json();
      expect(listing).toMatchObject({
        title: 'Tenis para correr Veloz 3',
        status: 'active',
        listingType: 'premium',
        availableQuantity: 5,
        discountPercent: 10,
        seller: { id: seller.id },
        categoryPath: [{ id: 'sl-root' }, { id: 'sl-shoes' }],
        installments: { count: 3 },
        variationAttributes: [
          { id: 'sl_color', values: ['Negro'] },
          { id: 'sl_size', values: ['40', '41'] },
        ],
      });
      expect(listing.variations[0].combination).toEqual([
        { attributeId: 'sl_color', value: 'Negro' },
        { attributeId: 'sl_size', value: '40' },
      ]);
      const weight = await ctx.prisma.listingAttribute.findFirstOrThrow({
        where: { listingId: listing.id, attributeId: 'sl_weight' },
      });
      expect(weight.valueNumber).toBe(0.3);

      const hit = await waitFor(async () => {
        await ctx.app.get(OutboxRelay).relayBatch();
        const search = await call(null, 'GET', '/api/v1/listings?q=veloz%20correr');
        return search.json().items.find((item: { id: string }) => item.id === listing.id);
      }, 15_000);
      expect(hit).toMatchObject({ availableQuantity: 5 });
    },
  );

  it(
    'checks the content against the category and the site rules',
    {
      meta: {
        validates:
          'No se publica con categoría, características, stock, precio, moneda, variantes o fotos inválidos, ni con datos de contacto.',
      },
    },
    async () => {
      const cases: [object, number, string][] = [
        [{ ...PLAIN, categoryId: 'sl-root' }, 422, 'category_not_leaf'],
        [{ ...PLAIN, attributes: [] }, 422, 'attribute_required'],
        [
          {
            ...PLAIN,
            attributes: [...PLAIN.attributes, { attributeId: 'sl_color', value: 'Rojo' }],
          },
          422,
          'attribute_not_in_category',
        ],
        [{ ...PLAIN, availableQuantity: undefined }, 422, 'stock_required'],
        [{ ...PLAIN, price: { amount: '100', currency: 'USD' } }, 422, 'currency_not_supported'],
        [{ ...PLAIN, originalPrice: cop(20_000) }, 422, 'invalid_original_price'],
        [
          { ...PLAIN, description: 'Escríbeme al WhatsApp 300 123 4567' },
          422,
          'contact_info_not_allowed',
        ],
        [
          { ...SHOES, variations: [SHOES.variations[0], SHOES.variations[0]] },
          422,
          'duplicate_variation',
        ],
        [{ ...PLAIN, pictures: ['https://example.com/a.jpg'] }, 422, 'validation_failed'],
        [{ ...PLAIN, pictures: ['/api/files/seed/demo.svg'] }, 422, 'picture_not_found'],
        [
          {
            ...PLAIN,
            pictures: [
              `/api/files/listings/${seller.id}/0f8fad5b-d9cb-469f-a165-70867728950e.webp`,
            ],
          },
          422,
          'picture_not_found',
        ],
      ];
      for (const [payload, status, code] of cases) {
        const res = await call(seller, 'POST', '/api/v1/listings', payload);
        expect([res.statusCode, res.json().code]).toEqual([status, code]);
      }
    },
  );
});

describe('managing my listings', () => {
  let shoesId: string;
  let socksId: string;
  let variationIds: string[];

  beforeAll(async () => {
    shoesId = (await call(seller, 'POST', '/api/v1/listings', SHOES)).json().id;
    socksId = (await call(seller, 'POST', '/api/v1/listings', PLAIN)).json().id;
    const detail = (await call(null, 'GET', `/api/v1/listings/${shoesId}`)).json();
    variationIds = detail.variations.map((v: { id: string }) => v.id);
  });

  it(
    'edits price, discount, stock and type; the sum follows the variations',
    {
      meta: {
        validates:
          'El vendedor puede cambiar precio, descuento, stock y tipo; el stock total sigue a las variantes y un descuento sin sentido se quita.',
      },
    },
    async () => {
      const res = await call(seller, 'PATCH', `/api/v1/listings/${shoesId}`, {
        price: cop(150_000),
        listingType: 'classic',
        variations: [{ id: variationIds[0], availableQuantity: 10 }],
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        price: cop(150_000),
        originalPrice: cop(200_000),
        listingType: 'classic',
        availableQuantity: 12,
        installments: null,
      });

      // Raising the price above the "before" price ends the discount.
      const raised = await call(seller, 'PATCH', `/api/v1/listings/${shoesId}`, {
        price: cop(210_000),
      });
      expect(raised.json()).toMatchObject({ originalPrice: null, discountPercent: null });

      const plain = await call(seller, 'PATCH', `/api/v1/listings/${socksId}`, {
        availableQuantity: 4,
        originalPrice: cop(35_000),
      });
      expect(plain.json()).toMatchObject({ availableQuantity: 4, discountPercent: 14 });
    },
  );

  it(
    'refuses stock on the listing when it has variations, and foreign variations',
    {
      meta: {
        validates:
          'En productos con variantes el stock se cambia en cada variante, y no se aceptan variantes de otro producto.',
      },
    },
    async () => {
      const res = await call(seller, 'PATCH', `/api/v1/listings/${shoesId}`, {
        availableQuantity: 3,
      });
      expect(res.json().code).toBe('use_variation_stock');
      const foreign = await call(seller, 'PATCH', `/api/v1/listings/${socksId}`, {
        variations: [{ id: variationIds[0], availableQuantity: 1 }],
      });
      expect(foreign.json().code).toBe('variation_not_found');
    },
  );

  it(
    'replaces pictures with new uploads and keeps the ones it already had',
    { meta: { validates: 'El vendedor puede agregar fotos nuevas y conservar las que ya tenía.' } },
    async () => {
      const added = await uploadPicture(ctx, seller);
      const res = await call(seller, 'PATCH', `/api/v1/listings/${shoesId}`, {
        pictures: [added, SHOES.pictures[0]],
      });
      expect(res.json().pictures).toEqual([added, SHOES.pictures[0]]);
    },
  );

  it(
    'locks the title once the listing has sales',
    {
      meta: {
        validates:
          'Cuando un producto ya tiene ventas no se le puede cambiar el título, pero sí la descripción.',
      },
    },
    async () => {
      await ctx.prisma.listing.update({ where: { id: socksId }, data: { soldQuantity: 1 } });
      const res = await call(seller, 'PATCH', `/api/v1/listings/${socksId}`, {
        title: 'Medias deportivas x6 pares',
      });
      expect([res.statusCode, res.json().code]).toEqual([409, 'listing_has_sales']);
      const description = await call(seller, 'PATCH', `/api/v1/listings/${socksId}`, {
        description: 'Ahora en algodón peinado.',
      });
      expect(description.statusCode).toBe(200);
    },
  );

  it(
    'pauses, reactivates and closes; paused listings leave search',
    {
      meta: {
        validates:
          'Una publicación pausada sale de la búsqueda, se reactiva solo con stock, y finalizada ya no se puede modificar.',
      },
    },
    async () => {
      const paused = await call(seller, 'POST', `/api/v1/listings/${socksId}/pause`);
      expect(paused.json().status).toBe('paused');
      await waitFor(async () => {
        await ctx.app.get(OutboxRelay).relayBatch();
        const search = await call(null, 'GET', '/api/v1/listings?q=medias%20deportivas');
        const found = search.json().items.some((item: { id: string }) => item.id === socksId);
        return found ? undefined : true;
      }, 15_000);

      await ctx.prisma.listing.update({ where: { id: socksId }, data: { availableQuantity: 0 } });
      const empty = await call(seller, 'POST', `/api/v1/listings/${socksId}/activate`);
      expect([empty.statusCode, empty.json().code]).toEqual([409, 'no_stock']);
      await call(seller, 'PATCH', `/api/v1/listings/${socksId}`, { availableQuantity: 2 });
      expect(
        (await call(seller, 'POST', `/api/v1/listings/${socksId}/activate`)).json().status,
      ).toBe('active');

      expect((await call(seller, 'POST', `/api/v1/listings/${socksId}/close`)).json().status).toBe(
        'closed',
      );
      const reopen = await call(seller, 'POST', `/api/v1/listings/${socksId}/activate`);
      expect(reopen.json().code).toBe('listing_closed');
      const edit = await call(seller, 'PATCH', `/api/v1/listings/${socksId}`, {
        availableQuantity: 5,
      });
      expect(edit.json().code).toBe('listing_closed');
    },
  );

  it(
    'never touches another seller’s listing or uses their pictures',
    {
      meta: {
        validates: 'Un vendedor no puede modificar publicaciones ajenas ni usar fotos de otro.',
      },
    },
    async () => {
      const other = await signUp(ctx, { verified: true });
      await becomeSeller(other);
      const borrowed = await call(other, 'POST', '/api/v1/listings', { ...PLAIN });
      expect(borrowed.json().code).toBe('picture_not_found');
      for (const [method, url, payload] of [
        ['PATCH', `/api/v1/listings/${shoesId}`, { description: 'Mío' }],
        ['POST', `/api/v1/listings/${shoesId}/pause`, undefined],
        ['POST', `/api/v1/listings/${shoesId}/close`, undefined],
      ] as const) {
        const res = await call(other, method, url, payload);
        expect([res.statusCode, res.json().code]).toEqual([404, 'listing_not_found']);
      }
      expect((await call(other, 'GET', '/api/v1/me/listings')).json().total).toBe(0);
    },
  );

  it(
    'lists mine with fees, variation stock and status counts',
    {
      meta: {
        validates:
          'El vendedor ve sus publicaciones con comisión, ganancia, stock por variante y cantidad por estado.',
      },
    },
    async () => {
      const res = await call(seller, 'GET', '/api/v1/me/listings?limit=50');
      expect(res.statusCode).toBe(200);
      const page = res.json();
      expect(page.counts).toEqual({ active: 2, paused: 0, closed: 1 });
      const shoes = page.items.find((item: { id: string }) => item.id === shoesId);
      expect(shoes).toMatchObject({
        status: 'active',
        listingType: 'classic',
        price: cop(210_000),
        // Classic in sl-root: 10 %.
        fee: cop(21_000),
        net: cop(189_000),
        variations: [
          { id: variationIds[0], label: 'Color: Negro · Talla: 40', availableQuantity: 10 },
          { id: variationIds[1], label: 'Color: Negro · Talla: 41', availableQuantity: 2 },
        ],
      });

      const closed = await call(seller, 'GET', '/api/v1/me/listings?status=closed');
      expect(closed.json().items.map((item: { id: string }) => item.id)).toEqual([socksId]);
      const query = await call(seller, 'GET', '/api/v1/me/listings?q=TENIS');
      expect(query.json().items.every((item: { title: string }) => /tenis/i.test(item.title))).toBe(
        true,
      );
    },
  );
});
