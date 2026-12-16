import { randomUUID } from 'node:crypto';
import type { CartDto } from '@mr/contracts';
import { createListing, signUp, startTestApp, type TestContext, type TestUser } from './helpers.js';

let ctx: TestContext;
let sellerA: TestUser;
let sellerB: TestUser;

beforeAll(async () => {
  ctx = await startTestApp();
  sellerA = await signUp(ctx, { verified: true, name: 'Cart Seller A' });
  sellerB = await signUp(ctx, { verified: true, name: 'Cart Seller B' });
});

afterAll(async () => {
  await ctx?.app.close();
});

/** The `mr_cart` cookie a response sets, as a request Cookie header ('' if cleared). */
function guestCookie(setCookie: string | string[] | undefined): string | undefined {
  const all = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cart = all.find((c) => c.startsWith('mr_cart='));
  return cart?.split(';')[0];
}

function cookies(...parts: (string | undefined)[]): Record<string, string> {
  const cookie = parts.filter(Boolean).join('; ');
  return cookie ? { cookie } : {};
}

async function addItem(
  cookie: string | undefined,
  payload: { listingId: string; variationId?: string; quantity?: number },
) {
  return ctx.http.inject({
    method: 'POST',
    url: '/api/v1/cart/items',
    headers: cookies(cookie),
    payload,
  });
}

async function getCart(cookie: string | undefined): Promise<CartDto> {
  const res = await ctx.http.inject({
    method: 'GET',
    url: '/api/v1/cart',
    headers: cookies(cookie),
  });
  expect(res.statusCode).toBe(200);
  return res.json<CartDto>();
}

describe('guest cart', () => {
  it(
    'is empty without a cookie and opens with the first item',
    {
      meta: {
        validates:
          'Un visitante sin cuenta puede llenar un carrito, y este calcula bien productos, envío y total.',
      },
    },
    async () => {
      expect((await getCart(undefined)).packages).toEqual([]);

      const listingId = await createListing(ctx, sellerA.id, { priceMinor: 2_000_000n });
      const res = await addItem(undefined, { listingId, quantity: 2 });
      expect(res.statusCode).toBe(201);
      const cookie = guestCookie(res.headers['set-cookie']);
      expect(cookie).toMatch(/^mr_cart=[\w-]{40,}$/);
      expect(String(res.headers['set-cookie'])).toContain('HttpOnly');

      const cart = await getCart(cookie);
      expect(cart.packages).toHaveLength(1);
      expect(cart.packages[0]!.seller.nickname).toBeTruthy();
      expect(cart.packages[0]!.items[0]).toMatchObject({
        listingId,
        quantity: 2,
        status: 'available',
        unitPrice: { amount: '2000000', currency: 'COP' },
        previousUnitPrice: null,
        subtotal: { amount: '4000000', currency: 'COP' },
      });
      // 40.000 is below free shipping: one flat fee for the package.
      expect(cart.shipping).toEqual({ amount: '990000', currency: 'COP' });
      expect(cart.total).toEqual({ amount: '4990000', currency: 'COP' });

      const count = await ctx.http.inject({
        method: 'GET',
        url: '/api/v1/cart/count',
        headers: cookies(cookie),
      });
      expect(count.json()).toEqual({ count: 2 });
    },
  );

  it(
    'adds up the same item and refuses more than the stock or the per-item limit',
    {
      meta: {
        validates:
          'Agregar otra vez un producto suma unidades, sin pasar del stock ni del máximo de 50 por producto.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, sellerA.id, { stock: 3 });
      const first = await addItem(undefined, { listingId });
      const cookie = guestCookie(first.headers['set-cookie']);

      const second = await addItem(cookie, { listingId, quantity: 2 });
      expect(second.statusCode).toBe(201);
      expect(second.headers['set-cookie']).toBeUndefined(); // the same cart
      const cart = second.json<CartDto>();
      expect(cart.packages[0]!.items).toHaveLength(1);
      expect(cart.packages[0]!.items[0]!.quantity).toBe(3);

      const tooMany = await addItem(cookie, { listingId });
      expect(tooMany.statusCode).toBe(409);
      expect(tooMany.json().code).toBe('out_of_stock');

      const plenty = await createListing(ctx, sellerA.id, { stock: 200 });
      await addItem(cookie, { listingId: plenty, quantity: 50 });
      const overLimit = await addItem(cookie, { listingId: plenty });
      expect(overLimit.statusCode).toBe(422);
      expect(overLimit.json().code).toBe('cart_quantity_limit');
    },
  );

  it(
    'makes one package per seller with its own shipping',
    {
      meta: {
        validates:
          'El carrito separa los productos por vendedor y cada uno cobra su envío; al llegar al mínimo, ese envío es gratis.',
      },
    },
    async () => {
      const cheap = await createListing(ctx, sellerA.id, { priceMinor: 3_000_000n });
      const cheapToo = await createListing(ctx, sellerA.id, { priceMinor: 5_000_000n });
      const fromB = await createListing(ctx, sellerB.id, { priceMinor: 2_500_000n });
      const first = await addItem(undefined, { listingId: cheap });
      const cookie = guestCookie(first.headers['set-cookie']);
      await addItem(cookie, { listingId: fromB });
      await addItem(cookie, { listingId: cheapToo });

      const cart = await getCart(cookie);
      // Newest first: seller A got the last item.
      expect(cart.packages.map((p) => p.seller.id)).toEqual([sellerA.id, sellerB.id]);
      const [a, b] = cart.packages;
      expect(a!.subtotal.amount).toBe('8000000'); // 80.000: free shipping together
      expect(a!.shipping.amount).toBe('0');
      expect(b!.shipping.amount).toBe('990000');
      expect(cart.itemCount).toBe(3);
      expect(cart.total!.amount).toBe('11490000');
    },
  );

  it(
    'needs a variation for listings that have them and names it',
    {
      meta: {
        validates:
          'En productos con variantes hay que elegir una, y el carrito muestra cuál se eligió.',
      },
    },
    async () => {
      await ctx.prisma.attribute.upsert({
        where: { id: 'cart-color' },
        create: { id: 'cart-color', name: 'Color' },
        update: {},
      });
      const listingId = await createListing(ctx, sellerA.id, {
        variations: [
          { combination: { 'cart-color': 'Rojo' }, stock: 2 },
          { combination: { 'cart-color': 'Azul' }, stock: 1 },
        ],
      });
      const missing = await addItem(undefined, { listingId });
      expect(missing.statusCode).toBe(422);
      expect(missing.json().code).toBe('variation_required');

      const blue = await ctx.prisma.listingVariation.findFirstOrThrow({
        where: { listingId, availableQuantity: 1 },
      });
      const res = await addItem(undefined, { listingId, variationId: blue.id });
      expect(res.statusCode).toBe(201);
      const item = res.json<CartDto>().packages[0]!.items[0]!;
      expect(item.variationLabel).toBe('Color: Azul');
      expect(item.availableQuantity).toBe(1);
    },
  );

  it(
    'refuses listings that do not exist or are not for sale',
    { meta: { validates: 'No se pueden agregar al carrito productos inexistentes o pausados.' } },
    async () => {
      const unknown = await addItem(undefined, { listingId: randomUUID() });
      expect(unknown.statusCode).toBe(404);
      expect(unknown.json().code).toBe('listing_not_found');

      const paused = await createListing(ctx, sellerA.id);
      await ctx.prisma.listing.update({ where: { id: paused }, data: { status: 'paused' } });
      const res = await addItem(undefined, { listingId: paused });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('listing_unavailable');
    },
  );
});

describe('cart contents over time', () => {
  it(
    'marks paused or sold-out items, leaves them out of the totals and shows price changes',
    {
      meta: {
        validates:
          'El carrito refleja lo que cambió desde que se llenó: productos pausados, menos stock y precios distintos.',
      },
    },
    async () => {
      const keeps = await createListing(ctx, sellerA.id, { priceMinor: 1_000_000n });
      const pauses = await createListing(ctx, sellerB.id, { priceMinor: 1_000_000n });
      const shrinks = await createListing(ctx, sellerA.id, { priceMinor: 1_000_000n, stock: 5 });
      const first = await addItem(undefined, { listingId: keeps });
      const cookie = guestCookie(first.headers['set-cookie']);
      await addItem(cookie, { listingId: pauses });
      await addItem(cookie, { listingId: shrinks, quantity: 4 });

      await ctx.prisma.listing.update({ where: { id: pauses }, data: { status: 'paused' } });
      await ctx.prisma.listing.update({ where: { id: shrinks }, data: { availableQuantity: 2 } });
      await ctx.prisma.listing.update({ where: { id: keeps }, data: { priceMinor: 900_000n } });

      const cart = await getCart(cookie);
      const items = cart.packages.flatMap((p) => p.items);
      const byListing = new Map(items.map((i) => [i.listingId, i]));
      expect(byListing.get(pauses)!.status).toBe('unavailable');
      expect(byListing.get(shrinks)).toMatchObject({
        status: 'insufficient_stock',
        quantity: 4,
        availableQuantity: 2,
        subtotal: { amount: '2000000' },
      });
      expect(byListing.get(keeps)).toMatchObject({
        unitPrice: { amount: '900000' },
        previousUnitPrice: { amount: '1000000' },
      });
      expect(cart.itemCount).toBe(3); // 1 + 2 left; the paused one counts for nothing
      expect(cart.subtotal!.amount).toBe('2900000');
      expect(cart.packages.find((p) => p.seller.id === sellerB.id)!.total.amount).toBe('0');
    },
  );

  it(
    'changes quantities and removes items, only in your own cart',
    {
      meta: {
        validates:
          'Cada persona puede cambiar o quitar productos de su carrito, pero nunca del carrito de otra.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, sellerA.id, { stock: 4 });
      const first = await addItem(undefined, { listingId });
      const cookie = guestCookie(first.headers['set-cookie']);
      const itemId = first.json<CartDto>().packages[0]!.items[0]!.id;

      const update = await ctx.http.inject({
        method: 'PATCH',
        url: `/api/v1/cart/items/${itemId}`,
        headers: cookies(cookie),
        payload: { quantity: 4 },
      });
      expect(update.statusCode).toBe(200);
      expect(update.json<CartDto>().packages[0]!.items[0]!.quantity).toBe(4);

      const tooMany = await ctx.http.inject({
        method: 'PATCH',
        url: `/api/v1/cart/items/${itemId}`,
        headers: cookies(cookie),
        payload: { quantity: 5 },
      });
      expect(tooMany.json().code).toBe('out_of_stock');

      // Another shopper (a different guest cart) cannot touch it.
      const other = await addItem(undefined, { listingId });
      const otherCookie = guestCookie(other.headers['set-cookie']);
      for (const method of ['PATCH', 'DELETE'] as const) {
        const res = await ctx.http.inject({
          method,
          url: `/api/v1/cart/items/${itemId}`,
          headers: cookies(otherCookie),
          ...(method === 'PATCH' ? { payload: { quantity: 1 } } : {}),
        });
        expect(res.statusCode).toBe(404);
        expect(res.json().code).toBe('cart_item_not_found');
      }

      const removed = await ctx.http.inject({
        method: 'DELETE',
        url: `/api/v1/cart/items/${itemId}`,
        headers: cookies(cookie),
      });
      expect(removed.statusCode).toBe(200);
      expect(removed.json<CartDto>().packages).toEqual([]);
    },
  );
});

describe('signed-in cart', () => {
  it(
    'refuses your own listings',
    { meta: { validates: 'Un vendedor no puede agregar al carrito sus propios productos.' } },
    async () => {
      const own = await createListing(ctx, sellerA.id);
      const res = await addItem(sellerA.cookie, { listingId: own });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('cannot_buy_own_listing');
    },
  );

  it(
    'merges the guest cart at sign-in, once, and clears the guest cookie',
    {
      meta: {
        validates:
          'Al iniciar sesión, el carrito de visitante se suma una sola vez al de la cuenta, sin los productos propios.',
      },
    },
    async () => {
      const buyer = await signUp(ctx);
      const shared = await createListing(ctx, sellerA.id, { stock: 10 });
      const guestOnly = await createListing(ctx, sellerB.id);
      const buyersOwn = await createListing(ctx, buyer.id);

      // Before signing in on this device, the user already had a cart elsewhere.
      await addItem(buyer.cookie, { listingId: shared, quantity: 1 });

      const first = await addItem(undefined, { listingId: shared, quantity: 2 });
      const guest = guestCookie(first.headers['set-cookie']);
      await addItem(guest, { listingId: guestOnly });
      await addItem(guest, { listingId: buyersOwn });

      const merged = await ctx.http.inject({
        method: 'GET',
        url: '/api/v1/cart',
        headers: cookies(buyer.cookie, guest),
      });
      expect(merged.statusCode).toBe(200);
      expect(guestCookie(merged.headers['set-cookie'])).toBe('mr_cart=');
      const items = merged.json<CartDto>().packages.flatMap((p) => p.items);
      expect(items.map((i) => [i.listingId, i.quantity]).sort()).toEqual(
        [
          [shared, 3],
          [guestOnly, 1],
        ].sort(),
      );

      // A stale cookie sent again changes nothing: the guest cart is gone.
      const again = await getCart(`${buyer.cookie}; ${guest}`);
      expect(again.itemCount).toBe(4);
      expect((await getCart(guest)).packages).toEqual([]);
    },
  );
});
