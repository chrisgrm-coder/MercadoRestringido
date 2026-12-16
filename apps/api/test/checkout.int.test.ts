import { randomUUID } from 'node:crypto';
import type { CartDto, PurchaseDto } from '@mr/contracts';
import { PurchaseExpiryService } from '../src/modules/ordering/index.js';
import { Clock } from '../src/shared/clock/clock.js';
import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
  buyNow,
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
let sellerA: TestUser;
let sellerB: TestUser;

const MINUTE = 60_000;

beforeAll(async () => {
  ctx = await startTestApp();
  sellerA = await signUp(ctx, { verified: true, name: 'Checkout Seller A' });
  sellerB = await signUp(ctx, { verified: true, name: 'Checkout Seller B' });
});

afterAll(async () => {
  await ctx?.app.close();
});

/**
 * Moves a purchase's deadline instead of the shared simulated clock: advancing the clock emits
 * events that would reach the next test files' handlers.
 */
async function deadlineIn(purchaseId: string, ms: number) {
  const expiresAt = new Date(ctx.app.get(Clock).now().getTime() + ms);
  await ctx.prisma.purchase.update({ where: { id: purchaseId }, data: { expiresAt } });
}

const stockOf = async (listingId: string) =>
  (await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } })).availableQuantity;

async function addToCart(user: TestUser, listingId: string, quantity = 1) {
  const res = await ctx.http.inject({
    method: 'POST',
    url: '/api/v1/cart/items',
    headers: { cookie: user.cookie },
    payload: { listingId, quantity },
  });
  expect(res.statusCode, res.body).toBe(201);
}

async function cartOf(user: TestUser): Promise<CartDto> {
  return (
    await ctx.http.inject({ method: 'GET', url: '/api/v1/cart', headers: { cookie: user.cookie } })
  ).json<CartDto>();
}

function checkoutCart(user: TestUser) {
  return ctx.http.inject({
    method: 'POST',
    url: '/api/v1/purchases',
    headers: { cookie: user.cookie },
    payload: { from: 'cart', newAddress: TEST_ADDRESS },
  });
}

describe('checking out the cart', () => {
  it(
    'buys every available item with one payment, one pack per seller',
    {
      meta: {
        validates:
          'Se compra todo el carrito con un solo pago: reserva el stock, separa por vendedor, deja fuera lo pausado y avisa por correo.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true, name: 'Cart Buyer' });
      const mug = await createListing(ctx, sellerA.id, { priceMinor: 2_000_000n, stock: 5 });
      const pen = await createListing(ctx, sellerA.id, { priceMinor: 1_000_000n, stock: 5 });
      const lamp = await createListing(ctx, sellerB.id, { priceMinor: 9_000_000n, stock: 2 });
      const paused = await createListing(ctx, sellerB.id, { stock: 3 });
      await addToCart(buyer, mug, 2);
      await addToCart(buyer, pen);
      await addToCart(buyer, lamp);
      await addToCart(buyer, paused);
      await ctx.prisma.listing.update({ where: { id: paused }, data: { status: 'paused' } });

      const placed = await checkoutCart(buyer);
      expect(placed.statusCode, placed.body).toBe(201);
      const purchase = placed.json<PurchaseDto>();
      expect(purchase).toMatchObject({ status: 'pending_payment', source: 'cart' });
      const bySeller = new Map(purchase.packs.map((p) => [p.seller.id, p]));
      // Seller A: 40.000 + 10.000 = 50.000, one flat shipping split 4:1 across the two orders.
      const packA = bySeller.get(sellerA.id)!;
      expect(packA.subtotal.amount).toBe('5000000');
      expect(packA.shipping.amount).toBe('990000');
      expect(packA.orders.map((o) => o.shipping.amount).sort()).toEqual(['198000', '792000']);
      // Seller B: 90.000 ships free; the paused listing is not bought.
      const packB = bySeller.get(sellerB.id)!;
      expect(packB.shipping.amount).toBe('0');
      expect(packB.orders.map((o) => o.listingId)).toEqual([lamp]);
      expect(purchase.total.amount).toBe('14990000');
      const orderTotals = purchase.packs
        .flatMap((p) => p.orders)
        .map((o) => BigInt(o.total.amount));
      expect(orderTotals.reduce((a, b) => a + b, 0n)).toBe(14_990_000n);

      // Reserved right away, for this purchase only.
      expect(await stockOf(mug)).toBe(3);
      expect(await stockOf(lamp)).toBe(1);
      expect(new Date(purchase.expiresAt).getTime() - new Date(purchase.createdAt).getTime()).toBe(
        30 * MINUTE,
      );

      const paid = await payPurchase(ctx, buyer, purchase.id, 'APRO');
      expect(paid.json()).toMatchObject({ status: 'approved', purchaseStatus: 'paid' });
      const after = await ctx.http.inject({
        method: 'GET',
        url: `/api/v1/purchases/${purchase.id}`,
        headers: { cookie: buyer.cookie },
      });
      expect(
        after
          .json<PurchaseDto>()
          .packs.flatMap((p) => p.orders)
          .every((o) => o.status === 'paid'),
      ).toBe(true);
      expect(await stockOf(mug)).toBe(3);
      const sold = await ctx.prisma.listing.findUniqueOrThrow({ where: { id: mug } });
      expect(sold.soldQuantity).toBe(2);

      // What was bought left the cart; the paused item stays for later.
      const cart = await cartOf(buyer);
      expect(cart.packages.flatMap((p) => p.items).map((i) => i.listingId)).toEqual([paused]);

      // One receipt for the buyer, one "¡Vendiste!" per order.
      await ctx.app.get(OutboxRelay).relayBatch();
      const receipt = await waitFor(() =>
        ctx.mailer.sent.find(
          (m) => m.to === buyer.email && m.subject === 'Tu compra está confirmada: 3 productos',
        ),
      );
      expect(receipt.text).toContain('149.900');
      const orderIds = purchase.packs.flatMap((p) => p.orders.map((o) => o.id));
      await waitFor(() =>
        orderIds.every((id) =>
          ctx.mailer.sent.some((m) => m.subject.startsWith('¡Vendiste!') && m.text?.includes(id)),
        )
          ? true
          : undefined,
      );
      expect(
        ctx.mailer.sent.filter((m) => m.to === buyer.email && m.text?.includes(purchase.id)),
      ).toHaveLength(1);
    },
  );

  it(
    'asks to review a cart with short stock, and refuses an empty one',
    {
      meta: {
        validates:
          'No se puede comprar un carrito vacío, y si falta stock se pide revisarlo antes de pagar.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const empty = await checkoutCart(buyer);
      expect(empty.statusCode).toBe(409);
      expect(empty.json().code).toBe('cart_empty');

      const listingId = await createListing(ctx, sellerA.id, { stock: 3 });
      await addToCart(buyer, listingId, 3);
      await ctx.prisma.listing.update({ where: { id: listingId }, data: { availableQuantity: 1 } });
      const short = await checkoutCart(buyer);
      expect(short.statusCode).toBe(409);
      expect(short.json().code).toBe('cart_needs_review');
    },
  );

  it(
    'replaces an unpaid cart checkout instead of reserving twice',
    {
      meta: {
        validates:
          'Volver a iniciar la compra del carrito reemplaza la anterior sin pagar y no reserva el stock dos veces.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const listingId = await createListing(ctx, sellerA.id, { stock: 4 });
      await addToCart(buyer, listingId, 2);

      const first = (await checkoutCart(buyer)).json<PurchaseDto>();
      expect(await stockOf(listingId)).toBe(2);
      const second = (await checkoutCart(buyer)).json<PurchaseDto>();
      expect(await stockOf(listingId)).toBe(2);

      const old = await ctx.prisma.purchase.findUniqueOrThrow({ where: { id: first.id } });
      expect(old.status).toBe('expired');
      const paid = await payPurchase(ctx, buyer, first.id, 'APRO');
      expect(paid.statusCode).toBe(409);
      expect(paid.json().code).toBe('checkout_expired');
      expect((await payPurchase(ctx, buyer, second.id, 'APRO')).json().purchaseStatus).toBe('paid');
    },
  );
});

describe('stock reservation', () => {
  it(
    'gives the stock back when nobody pays in time, even after a rejection',
    {
      meta: {
        validates:
          'Si nadie paga a tiempo, la compra se cancela y el stock vuelve a la venta, una sola vez.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const listingId = await createListing(ctx, sellerA.id, { stock: 3 });
      const purchase = (await buyNow(ctx, buyer, { listingId, quantity: 2 })).json<PurchaseDto>();
      await payPurchase(ctx, buyer, purchase.id, 'OTHE');
      expect(await stockOf(listingId)).toBe(1);

      await deadlineIn(purchase.id, MINUTE);
      await ctx.app.get(PurchaseExpiryService).expireDue();
      expect(await stockOf(listingId)).toBe(1); // not yet

      await deadlineIn(purchase.id, -1);
      await ctx.app.get(PurchaseExpiryService).expireDue();
      expect(await stockOf(listingId)).toBe(3);
      const order = await ctx.prisma.order.findFirstOrThrow({
        where: { purchaseId: purchase.id },
        include: { history: { orderBy: { at: 'asc' } } },
      });
      expect(order.status).toBe('cancelled');
      expect(order.history.at(-1)?.note).toBe('Reservation expired');

      const late = await payPurchase(ctx, buyer, purchase.id, 'APRO');
      expect(late.statusCode).toBe(409);
      expect(late.json().code).toBe('checkout_expired');
      // Expiring twice gives nothing back twice.
      await ctx.app.get(PurchaseExpiryService).expireDue();
      expect(await stockOf(listingId)).toBe(3);
    },
  );

  it(
    'expires on the spot when someone pays after the deadline, before the sweep',
    {
      meta: {
        validates:
          'Si alguien intenta pagar después del plazo, no se le cobra y el stock se libera de inmediato.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const listingId = await createListing(ctx, sellerA.id, { stock: 1 });
      const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
      expect(await stockOf(listingId)).toBe(0);

      await deadlineIn(purchase.id, -1);
      const late = await payPurchase(ctx, buyer, purchase.id, 'APRO');
      expect(late.json().code).toBe('checkout_expired');
      expect(await stockOf(listingId)).toBe(1);
      expect(await ctx.prisma.payment.count({ where: { purchaseId: purchase.id } })).toBe(0);
    },
  );

  it(
    'leaves a purchase alone while its charge is in flight',
    {
      meta: {
        validates: 'Una compra no vence ni acepta otro pago mientras su cobro está en curso.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const listingId = await createListing(ctx, sellerA.id, { stock: 2 });
      const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
      // Simulate a charge that started a moment ago (database time).
      await ctx.prisma.$executeRaw`
      UPDATE ordering.purchases SET charging_since = date_trunc('milliseconds', clock_timestamp())
       WHERE id = ${purchase.id}::uuid`;

      await deadlineIn(purchase.id, -1);
      await ctx.app.get(PurchaseExpiryService).expireDue();
      expect(
        (await ctx.prisma.purchase.findUniqueOrThrow({ where: { id: purchase.id } })).status,
      ).toBe('pending_payment');
      const second = await payPurchase(ctx, buyer, purchase.id, 'APRO');
      expect(second.statusCode).toBe(409);
      expect(second.json().code).toBe('payment_in_progress');
      expect(await stockOf(listingId)).toBe(1);
    },
  );
});

describe('concurrency', () => {
  it(
    'sells the last unit once when two buyers race for it',
    {
      meta: {
        validates:
          'Si dos compradores quieren la última unidad al mismo tiempo, solo uno la consigue.',
      },
    },
    async () => {
      const [one, two] = await Promise.all([
        signUp(ctx, { verified: true }),
        signUp(ctx, { verified: true }),
      ]);
      const listingId = await createListing(ctx, sellerB.id, { stock: 1 });
      const results = await Promise.all([
        buyNow(ctx, one, { listingId }),
        buyNow(ctx, two, { listingId }),
      ]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.statusCode === 409)!.json().code).toBe('out_of_stock');
      expect(await stockOf(listingId)).toBe(0);
    },
  );

  it(
    'never runs two charges of one purchase at once',
    {
      meta: {
        validates: 'Aunque se envíen varios pagos a la vez por la misma compra, solo se cobra uno.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const listingId = await createListing(ctx, sellerB.id, { stock: 2 });
      const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();

      const attempts = await Promise.all(
        Array.from({ length: 4 }, () => payPurchase(ctx, buyer, purchase.id, 'APRO', randomUUID())),
      );
      const approved = attempts.filter((r) => r.statusCode === 200);
      expect(approved).toHaveLength(1);
      for (const refused of attempts.filter((r) => r.statusCode !== 200)) {
        expect(refused.statusCode).toBe(409);
        expect(['payment_in_progress', 'order_already_paid']).toContain(refused.json().code);
      }
      const charges = await ctx.prisma.payment.count({
        where: { purchaseId: purchase.id, status: 'approved' },
      });
      expect(charges).toBe(1);
    },
  );

  it(
    'checks out two carts that share listings without deadlocking',
    {
      meta: {
        validates:
          'Dos compradores con los mismos productos pueden comprar al mismo tiempo sin bloquearse entre sí.',
      },
    },
    async () => {
      const [one, two] = await Promise.all([
        signUp(ctx, { verified: true }),
        signUp(ctx, { verified: true }),
      ]);
      const x = await createListing(ctx, sellerA.id, { stock: 10 });
      const y = await createListing(ctx, sellerB.id, { stock: 10 });
      // Opposite cart orders: without a fixed lock order these could wait on each other.
      await addToCart(one, x);
      await addToCart(one, y);
      await addToCart(two, y);
      await addToCart(two, x);
      const results = await Promise.all([checkoutCart(one), checkoutCart(two)]);
      expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
      expect(await stockOf(x)).toBe(8);
      expect(await stockOf(y)).toBe(8);
    },
  );
});
