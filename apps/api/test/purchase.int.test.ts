import { randomUUID } from 'node:crypto';
import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
  buyNow,
  card,
  createListing,
  payPurchase,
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

const placeOrder = (user: TestUser, listingId: string, quantity = 1) =>
  buyNow(ctx, user, { listingId, quantity });
const pay = (user: TestUser, purchaseId: string, holder: string, key?: string) =>
  payPurchase(ctx, user, purchaseId, holder, key);
/** The only order of a "Buy now" purchase. */
const onlyOrder = (purchase: { packs: { orders: { id: string }[] }[] }) =>
  purchase.packs[0]!.orders[0]!;

describe('catalog (public)', () => {
  it(
    'browses, filters by parent category, searches and shows details',
    {
      meta: {
        validates:
          'Cualquiera puede ver, filtrar y buscar productos sin cuenta, y nunca se muestra el e-mail del vendedor.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id);

      const page = await ctx.http.inject({
        method: 'GET',
        url: '/api/v1/listings?category=test-root&sort=newest',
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
    },
  );

  it(
    'answers 404 problem details for unknown listings',
    {
      meta: {
        validates: 'Un producto que no existe responde con un error claro de "no encontrado".',
      },
    },
    async () => {
      const res = await ctx.http.inject({ method: 'GET', url: `/api/v1/listings/${randomUUID()}` });
      expect(res.statusCode).toBe(404);
      expect(res.json().code).toBe('listing_not_found');
    },
  );
});

describe('checkout', () => {
  it(
    'quotes the price with flat shipping',
    {
      meta: {
        validates: 'Antes de pagar, el comprador ve el subtotal, el envío y el total correctos.',
      },
    },
    async () => {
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
    },
  );

  it(
    'buys: a rejected payment keeps the reservation, the retry approves, emails both sides',
    {
      meta: {
        validates:
          'Si el pago se rechaza se conserva la reserva, al reintentar se completa la compra, y se avisa a comprador y vendedor.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 3 });

      const placed = await placeOrder(buyer, listingId, 2);
      expect(placed.statusCode).toBe(201);
      const purchase = placed.json();
      expect(purchase).toMatchObject({ status: 'pending_payment', source: 'buy_now' });
      expect(purchase.shippingAddress).toMatchObject({ city: 'Bogotá', country: 'CO' });
      const order = onlyOrder(purchase);
      expect(order).toMatchObject({ status: 'pending_payment', quantity: 2 });
      expect(await stockOf(listingId)).toBe(1);

      const rejected = await pay(buyer, purchase.id, 'OTHE');
      expect(rejected.statusCode).toBe(200);
      expect(rejected.json()).toMatchObject({
        status: 'rejected',
        purchaseStatus: 'payment_rejected',
      });
      expect(await stockOf(listingId)).toBe(1); // still reserved for the retry

      const approved = await pay(buyer, purchase.id, 'APRO');
      expect(approved.json()).toMatchObject({ status: 'approved', purchaseStatus: 'paid' });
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
    },
  );

  it(
    'replays a payment with the same Idempotency-Key without charging twice',
    {
      meta: {
        validates: 'Repetir el mismo pago, por doble clic o mala conexión, no cobra dos veces.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id);
      const purchase = (await placeOrder(buyer, listingId)).json();
      const key = randomUUID();

      const first = await pay(buyer, purchase.id, 'APRO', key);
      const second = await pay(buyer, purchase.id, 'APRO', key);
      expect(second.statusCode).toBe(200);
      expect(second.json().paymentId).toBe(first.json().paymentId);
      expect(await ctx.prisma.payment.count({ where: { purchaseId: purchase.id } })).toBe(1);

      const again = await pay(buyer, purchase.id, 'APRO');
      expect(again.statusCode).toBe(409);
      expect(again.json().code).toBe('order_already_paid');
    },
  );

  it(
    'refuses to oversell',
    { meta: { validates: 'No se pueden comprar más unidades de las que hay en stock.' } },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 1 });
      const res = await placeOrder(buyer, listingId, 2);
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('out_of_stock');
    },
  );

  it(
    'requires a verified email to place an order',
    { meta: { validates: 'Para comprar hay que haber confirmado el e-mail.' } },
    async () => {
      const unverified = await signUp(ctx);
      const listingId = await createListing(ctx, seller.id);
      const res = await placeOrder(unverified, listingId);
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('email_not_verified');
    },
  );

  it(
    "hides other people's orders and blocks buying your own listing",
    {
      meta: {
        validates:
          'Nadie puede ver ni pagar compras ajenas, y un vendedor no puede comprarse a sí mismo.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id);
      const purchase = (await placeOrder(buyer, listingId)).json();
      const stranger = await signUp(ctx, { verified: true });

      for (const url of [
        `/api/v1/orders/${onlyOrder(purchase).id}`,
        `/api/v1/purchases/${purchase.id}`,
      ]) {
        const peek = await ctx.http.inject({
          method: 'GET',
          url,
          headers: { cookie: stranger.cookie },
        });
        expect(peek.statusCode).toBe(404);
      }
      const paid = await pay(stranger, purchase.id, 'APRO');
      expect(paid.statusCode).toBe(404);
      expect(paid.json().code).toBe('purchase_not_found');

      const own = await placeOrder(seller, listingId);
      expect(own.statusCode).toBe(409);
      expect(own.json().code).toBe('cannot_buy_own_listing');
    },
  );

  it(
    'requires an Idempotency-Key header to pay',
    {
      meta: { validates: 'Todo pago debe llevar un identificador único que evita cobros dobles.' },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id);
      const purchase = (await placeOrder(buyer, listingId)).json();
      const res = await ctx.http.inject({
        method: 'POST',
        url: `/api/v1/purchases/${purchase.id}/payments`,
        headers: { cookie: buyer.cookie },
        payload: card('APRO'),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().code).toBe('idempotency_key_required');
    },
  );

  it(
    'refuses an Idempotency-Key already used for another purchase',
    {
      meta: {
        validates:
          'El identificador de un pago no sirve para pagar otra compra: la segunda queda sin cobrar y se puede pagar aparte.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id);
      const first = (await placeOrder(buyer, listingId)).json();
      const second = (await placeOrder(buyer, listingId)).json();
      const key = randomUUID();
      expect((await pay(buyer, first.id, 'APRO', key)).json().status).toBe('approved');

      const reused = await pay(buyer, second.id, 'APRO', key);
      expect(reused.statusCode).toBe(409);
      expect(reused.json().code).toBe('idempotency_key_reused');
      expect(await ctx.prisma.payment.count({ where: { purchaseId: second.id } })).toBe(0);

      // The refused attempt does not block the purchase.
      const own = await pay(buyer, second.id, 'APRO');
      expect(own.json()).toMatchObject({ status: 'approved', purchaseStatus: 'paid' });
    },
  );

  it(
    'survives an unreachable payment provider and charges once on retry',
    {
      meta: {
        validates:
          'Si el medio de pago no responde, se avisa al comprador y al reintentar se le cobra una sola vez, incluso si el primer cobro sí se había hecho.',
      },
    },
    async () => {
      const key = randomUUID();
      // The web sends a new key on every click; a network retry repeats the same one.
      for (const retryKey of [key, randomUUID()]) {
        const firstKey = retryKey === key ? key : randomUUID();
        const listingId = await createListing(ctx, seller.id, { stock: 2 });
        const purchase = (await placeOrder(buyer, listingId)).json();
        const realFetch = globalThis.fetch;
        let mode: 'down' | 'answer lost' | 'up' = 'down';
        let chargedId: string | undefined;
        const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
          const isCharge = init?.method === 'POST' && String(input).endsWith('/v1/payments');
          if (!isCharge || mode === 'up') return realFetch(input, init);
          if (mode === 'answer lost') {
            chargedId = ((await (await realFetch(input, init)).json()) as { id: string }).id;
          }
          throw new TypeError('fetch failed');
        });
        try {
          const down = await pay(buyer, purchase.id, 'APRO', firstKey);
          expect(down.statusCode).toBe(502);
          expect(down.json().code).toBe('psp_unavailable');

          mode = 'answer lost';
          expect((await pay(buyer, purchase.id, 'APRO', firstKey)).statusCode).toBe(502);
          expect(chargedId).toBeDefined();

          mode = 'up';
          const retry = await pay(buyer, purchase.id, 'APRO', retryKey);
          expect(retry.json()).toMatchObject({ status: 'approved', purchaseStatus: 'paid' });
        } finally {
          spy.mockRestore();
        }
        const payments = await ctx.prisma.payment.findMany({ where: { purchaseId: purchase.id } });
        expect(payments).toHaveLength(1);
        expect(payments[0]!.pspPaymentId).toBe(chargedId);
        expect(await stockOf(listingId)).toBe(1);
      }
    },
  );

  it(
    'does not sell a paused listing through "Buy now"',
    {
      meta: {
        validates: 'Una publicación pausada no se puede cotizar ni comprar con "Comprar ahora".',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 3 });
      await ctx.prisma.listing.update({ where: { id: listingId }, data: { status: 'paused' } });

      const quote = await ctx.http.inject({
        method: 'GET',
        url: `/api/v1/checkout/quote?listingId=${listingId}&quantity=1`,
        headers: { cookie: buyer.cookie },
      });
      const placed = await placeOrder(buyer, listingId);
      for (const res of [quote, placed]) {
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json().code).toBe('listing_unavailable');
      }
      expect(await stockOf(listingId)).toBe(3);
    },
  );

  it(
    "does not ship to someone else's saved address",
    {
      meta: {
        validates:
          'Nadie puede comprar usando la dirección guardada de otra persona; no se crea la compra ni se reserva stock.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 3 });
      const owner = await signUp(ctx, { verified: true });
      const other = await signUp(ctx, { verified: true });
      const address = await ctx.prisma.address.create({
        data: { ...TEST_ADDRESS, userId: owner.id },
      });

      const res = await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/purchases',
        headers: { cookie: other.cookie },
        payload: { from: 'listing', listing: { listingId, quantity: 1 }, addressId: address.id },
      });
      expect(res.statusCode, res.body).toBe(404);
      expect(res.json().code).toBe('address_not_found');
      expect(await ctx.prisma.purchase.count({ where: { buyerId: other.id } })).toBe(0);
      expect(await stockOf(listingId)).toBe(3);
    },
  );
});

describe('identity for v0.1', () => {
  it(
    'generates a nickname at sign-up and activates the user on email verification',
    {
      meta: {
        validates:
          'Al registrarse se asigna un apodo, y la cuenta se activa al abrir el enlace del correo de verificación.',
      },
    },
    async () => {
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
    },
  );

  it(
    'saves addresses; the first becomes the default',
    {
      meta: {
        validates: 'Se pueden guardar varias direcciones, y la primera queda como principal.',
      },
    },
    async () => {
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
    },
  );
});
