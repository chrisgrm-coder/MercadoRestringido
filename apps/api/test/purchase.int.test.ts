import { randomUUID } from 'node:crypto';
import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
  card,
  createListing,
  signUp,
  startTestApp,
  TEST_ADDRESS,
  type TestContext,
  type TestUser,
  waitFor,
} from './helpers.js';

let ctx: TestContext;
let seller: TestUser;
let buyer: TestUser;

beforeAll(async () => {
  ctx = await startTestApp();
  seller = await signUp(ctx, { verified: true, name: 'Seller Person' });
  buyer = await signUp(ctx, { verified: true, name: 'Buyer Person' });
});

afterAll(async () => {
  await ctx?.app.close();
});

const stockOf = async (listingId: string) =>
  (await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } })).availableQuantity;

async function placeOrder(user: TestUser, listingId: string, quantity = 1) {
  return ctx.http.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: { cookie: user.cookie },
    payload: { listingId, quantity, newAddress: TEST_ADDRESS },
  });
}

async function pay(user: TestUser, orderId: string, holder: string, key = randomUUID()) {
  return ctx.http.inject({
    method: 'POST',
    url: `/api/v1/orders/${orderId}/payments`,
    headers: { cookie: user.cookie, 'idempotency-key': key },
    payload: card(holder),
  });
}

describe('catalog (public)', () => {
  it('browses, filters by parent category, searches and shows details', async () => {
    const listingId = await createListing(ctx, seller.id);

    const page = await ctx.http.inject({
      method: 'GET',
      url: '/api/v1/listings?category=test-root',
    });
    expect(page.statusCode).toBe(200);
    expect(page.json().items.map((i: { id: string }) => i.id)).toContain(listingId);

    const search = await ctx.http.inject({ method: 'GET', url: '/api/v1/listings?q=GADGET' });
    expect(search.json().total).toBeGreaterThan(0);

    const detail = await ctx.http.inject({ method: 'GET', url: `/api/v1/listings/${listingId}` });
    expect(detail.json()).toMatchObject({
      id: listingId,
      price: { amount: '1000000', currency: 'COP' },
      categoryPath: [{ id: 'test-root' }, { id: 'test-leaf' }],
    });
    // Only the public nickname is exposed, never the email.
    expect(detail.json().seller.nickname).toMatch(/^SELLERPERSON\d+$/);
    expect(detail.body).not.toContain(seller.email);

    const tree = await ctx.http.inject({ method: 'GET', url: '/api/v1/categories' });
    expect(tree.json().items).toContainEqual(
      expect.objectContaining({
        id: 'test-root',
        children: [expect.objectContaining({ id: 'test-leaf' })],
      }),
    );
  });

  it('answers 404 problem details for unknown listings', async () => {
    const res = await ctx.http.inject({ method: 'GET', url: `/api/v1/listings/${randomUUID()}` });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe('listing_not_found');
  });
});

describe('checkout', () => {
  it('quotes the price with flat shipping', async () => {
    const listingId = await createListing(ctx, seller.id, { priceMinor: 1_000_000n });
    const res = await ctx.http.inject({
      method: 'GET',
      url: `/api/v1/checkout/quote?listingId=${listingId}&quantity=2`,
      headers: { cookie: buyer.cookie },
    });
    expect(res.json()).toMatchObject({
      subtotal: { amount: '2000000' },
      shipping: { amount: '990000' },
      total: { amount: '2990000' },
    });
  });

  it('buys: rejected payment gives stock back, retry approves, emails both sides', async () => {
    const listingId = await createListing(ctx, seller.id, { stock: 3 });

    const placed = await placeOrder(buyer, listingId, 2);
    expect(placed.statusCode).toBe(201);
    const order = placed.json();
    expect(order).toMatchObject({ status: 'pending_payment', quantity: 2 });
    expect(order.shippingAddress).toMatchObject({ city: 'Bogotá', country: 'CO' });
    expect(await stockOf(listingId)).toBe(1);

    const rejected = await pay(buyer, order.id, 'OTHE');
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json()).toMatchObject({ status: 'rejected', orderStatus: 'payment_rejected' });
    expect(await stockOf(listingId)).toBe(3);

    const approved = await pay(buyer, order.id, 'APRO');
    expect(approved.json()).toMatchObject({ status: 'approved', orderStatus: 'paid' });
    expect(await stockOf(listingId)).toBe(1);

    const detail = await ctx.http.inject({
      method: 'GET',
      url: `/api/v1/orders/${order.id}`,
      headers: { cookie: buyer.cookie },
    });
    expect(detail.json().history.map((h: { status: string }) => h.status)).toEqual([
      'pending_payment',
      'payment_rejected',
      'pending_payment',
      'paid',
    ]);

    const sales = await ctx.http.inject({
      method: 'GET',
      url: '/api/v1/orders?role=seller',
      headers: { cookie: seller.cookie },
    });
    expect(sales.json().items.map((o: { id: string }) => o.id)).toContain(order.id);

    await ctx.app.get(OutboxRelay).relayBatch();
    await waitFor(() =>
      ctx.mailer.sent.find(
        (m) => m.to === buyer.email && m.subject.startsWith('Tu compra está confirmada'),
      ),
    );
    await waitFor(() =>
      ctx.mailer.sent.find((m) => m.to === seller.email && m.subject.startsWith('¡Vendiste!')),
    );
  });

  it('replays a payment with the same Idempotency-Key without charging twice', async () => {
    const listingId = await createListing(ctx, seller.id);
    const order = (await placeOrder(buyer, listingId)).json();
    const key = randomUUID();

    const first = await pay(buyer, order.id, 'APRO', key);
    const second = await pay(buyer, order.id, 'APRO', key);
    expect(second.statusCode).toBe(200);
    expect(second.json().paymentId).toBe(first.json().paymentId);
    expect(await ctx.prisma.payment.count({ where: { orderId: order.id } })).toBe(1);

    const again = await pay(buyer, order.id, 'APRO');
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('order_already_paid');
  });

  it('refuses to oversell', async () => {
    const listingId = await createListing(ctx, seller.id, { stock: 1 });
    const res = await placeOrder(buyer, listingId, 2);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('out_of_stock');
  });

  it('requires a verified email to place an order', async () => {
    const unverified = await signUp(ctx);
    const listingId = await createListing(ctx, seller.id);
    const res = await placeOrder(unverified, listingId);
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('email_not_verified');
  });

  it("hides other people's orders and blocks buying your own listing", async () => {
    const listingId = await createListing(ctx, seller.id);
    const order = (await placeOrder(buyer, listingId)).json();
    const stranger = await signUp(ctx, { verified: true });

    const peek = await ctx.http.inject({
      method: 'GET',
      url: `/api/v1/orders/${order.id}`,
      headers: { cookie: stranger.cookie },
    });
    expect(peek.statusCode).toBe(404);
    expect((await pay(stranger, order.id, 'APRO')).statusCode).toBe(404);

    const own = await placeOrder(seller, listingId);
    expect(own.statusCode).toBe(409);
    expect(own.json().code).toBe('cannot_buy_own_listing');
  });

  it('requires an Idempotency-Key header to pay', async () => {
    const listingId = await createListing(ctx, seller.id);
    const order = (await placeOrder(buyer, listingId)).json();
    const res = await ctx.http.inject({
      method: 'POST',
      url: `/api/v1/orders/${order.id}/payments`,
      headers: { cookie: buyer.cookie },
      payload: card('APRO'),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('idempotency_key_required');
  });
});

describe('identity for v0.1', () => {
  it('generates a nickname at sign-up and activates the user on email verification', async () => {
    const user = await signUp(ctx, { name: 'Lucía Fernández' });
    const me = await ctx.http.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: user.cookie },
    });
    expect(me.json()).toMatchObject({ emailVerified: false, status: 'pending_verification' });
    expect(me.json().nickname).toMatch(/^LUCIAFERNANDEZ\d+$/);

    const email = await waitFor(() => ctx.mailer.sent.find((m) => m.to === user.email));
    expect(email.subject).toBe('Verifica tu cuenta de MercadoRestringido');
    const link = /href="([^"]+)"/.exec(email.html)?.[1];
    expect(link).toBeTruthy();
    const url = new URL(link!);
    const verify = await ctx.http.inject({ method: 'GET', url: url.pathname + url.search });
    expect([200, 302]).toContain(verify.statusCode);

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row).toMatchObject({ emailVerified: true, status: 'active' });
  });

  it('saves addresses; the first becomes the default', async () => {
    const user = await signUp(ctx, { verified: true });
    const create = () =>
      ctx.http.inject({
        method: 'POST',
        url: '/api/v1/me/addresses',
        headers: { cookie: user.cookie },
        payload: TEST_ADDRESS,
      });
    const first = (await create()).json();
    expect(first).toMatchObject({ isDefaultShipping: true, country: 'CO', city: 'Bogotá' });
    expect(first.zipCode).toBeUndefined();
    expect((await create()).json().isDefaultShipping).toBe(false);
    const list = await ctx.http.inject({
      method: 'GET',
      url: '/api/v1/me/addresses',
      headers: { cookie: user.cookie },
    });
    expect(list.json().items).toHaveLength(2);
  });
});
