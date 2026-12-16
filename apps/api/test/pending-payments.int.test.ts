import { randomUUID } from 'node:crypto';
import type { PaymentResultDto, PurchaseDto } from '@mr/contracts';
import { signWebhook } from '@mr/fake-psp/signature';
import { ENV, type Env } from '../src/config/env.js';
import { PurchaseExpiryService } from '../src/modules/ordering/index.js';
import { Clock } from '../src/shared/clock/clock.js';
import { TEST_FAKE_PSP_PORT } from './global-setup.js';
import {
  buyNow,
  card,
  createListing,
  payPurchase,
  signUp,
  startTestApp,
  type TestContext,
  type TestUser,
  waitFor,
} from './helpers.js';

let ctx: TestContext;
let seller: TestUser;

const PSP = `http://127.0.0.1:${TEST_FAKE_PSP_PORT}`;

beforeAll(async () => {
  ctx = await startTestApp();
  seller = await signUp(ctx, { verified: true, name: 'Pending Seller' });
});

afterAll(async () => {
  await ctx?.app.close();
});

const stockOf = async (listingId: string) =>
  (await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } })).availableQuantity;

async function purchaseOf(user: TestUser, purchaseId: string): Promise<PurchaseDto> {
  const res = await ctx.http.inject({
    method: 'GET',
    url: `/api/v1/purchases/${purchaseId}`,
    headers: { cookie: user.cookie },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<PurchaseDto>();
}

/** Places a purchase of one new listing and pays it with CONT: the PSP leaves it pending. */
async function pendingPurchase(options: { stock?: number } = {}) {
  const buyer = await signUp(ctx, { verified: true, name: 'Pending Buyer' });
  const listingId = await createListing(ctx, seller.id, { stock: options.stock ?? 3 });
  const placed = await buyNow(ctx, buyer, { listingId });
  expect(placed.statusCode, placed.body).toBe(201);
  const purchaseId = placed.json<PurchaseDto>().id;
  const paid = await payPurchase(ctx, buyer, purchaseId, 'CONT');
  expect(paid.statusCode, paid.body).toBe(200);
  expect(paid.json<PaymentResultDto>()).toMatchObject({
    status: 'pending',
    purchaseStatus: 'payment_pending',
  });
  const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { purchaseId } });
  return { buyer, listingId, purchaseId, pspPaymentId: payment.pspPaymentId! };
}

/** The fake PSP decides now (its sandbox endpoint), as it would after a while. */
async function resolveAtPsp(pspPaymentId: string, status: 'approved' | 'rejected') {
  const res = await fetch(`${PSP}/v1/sandbox/payments/${pspPaymentId}/resolve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  expect(res.status).toBe(200);
}

/** Delivers the PSP's notification for a payment, signed as the PSP signs it. */
function webhook(
  pspPaymentId: string,
  options: { secret?: string; ts?: number; requestId?: string } = {},
) {
  const secret = options.secret ?? ctx.app.get<Env>(ENV).FAKE_PSP_WEBHOOK_SECRET;
  const requestId = options.requestId ?? randomUUID();
  const ts = String(options.ts ?? Date.now());
  return ctx.http.inject({
    method: 'POST',
    url: '/api/v1/payments/webhooks/fake-psp',
    headers: {
      'x-request-id': requestId,
      'x-signature': signWebhook(secret, pspPaymentId, requestId, ts),
    },
    payload: { type: 'payment', action: 'payment.updated', data: { id: pspPaymentId } },
  });
}

describe('pending payments (CONT)', () => {
  it(
    'keeps the stock reserved and blocks other attempts until the PSP decides',
    {
      meta: {
        validates:
          'Mientras un pago está en revisión, el stock sigue reservado y no se puede intentar otro pago.',
      },
    },
    async () => {
      const { buyer, listingId, purchaseId } = await pendingPurchase();
      expect(await stockOf(listingId)).toBe(2);

      const purchase = await purchaseOf(buyer, purchaseId);
      expect(purchase.status).toBe('payment_pending');
      expect(purchase.packs[0]!.orders[0]!.status).toBe('pending_payment');

      const again = await payPurchase(ctx, buyer, purchaseId, 'APRO');
      expect(again.statusCode).toBe(409);
      expect(again.json()).toMatchObject({ code: 'payment_in_progress' });
    },
  );

  it(
    'is approved by the signed webhook: orders paid, emails sent, once',
    {
      meta: {
        validates:
          'Cuando el medio de pago aprueba un pago pendiente, la compra queda pagada y se avisa una sola vez, aunque la notificación se repita.',
      },
    },
    async () => {
      const { buyer, listingId, purchaseId, pspPaymentId } = await pendingPurchase();
      await resolveAtPsp(pspPaymentId, 'approved');

      const first = await webhook(pspPaymentId);
      expect(first.statusCode, first.body).toBe(200);
      await waitFor(
        async () => (await purchaseOf(buyer, purchaseId)).status === 'paid' || undefined,
      );

      // A repeated notification changes nothing (no second event, no second sale).
      expect((await webhook(pspPaymentId)).statusCode).toBe(200);
      const purchase = await purchaseOf(buyer, purchaseId);
      expect(purchase.packs[0]!.orders[0]!.status).toBe('paid');
      expect(await stockOf(listingId)).toBe(2);
      const listing = await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } });
      expect(listing.soldQuantity).toBe(1);
      const events = await ctx.prisma.outboxEvent.count({
        where: { type: 'ordering.purchase_paid', aggregate: `purchase:${purchaseId}` },
      });
      expect(events).toBe(1);
      await waitFor(() =>
        ctx.mailer.sent.find((m) => m.to === buyer.email && m.subject.includes('confirmada')),
      );

      // The same Idempotency-Key now replays the settled outcome.
      const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { purchaseId } });
      const replay = await payPurchase(ctx, buyer, purchaseId, 'CONT', payment.idempotencyKey);
      expect(replay.json<PaymentResultDto>()).toMatchObject({
        status: 'approved',
        purchaseStatus: 'paid',
      });
    },
  );

  it(
    'when rejected later, lets the buyer retry with another card',
    {
      meta: {
        validates:
          'Si un pago pendiente termina rechazado, el comprador puede intentar con otra tarjeta sin perder su reserva.',
      },
    },
    async () => {
      const { buyer, listingId, purchaseId, pspPaymentId } = await pendingPurchase();
      await resolveAtPsp(pspPaymentId, 'rejected');
      expect((await webhook(pspPaymentId)).statusCode).toBe(200);
      await waitFor(
        async () =>
          (await purchaseOf(buyer, purchaseId)).status === 'payment_rejected' || undefined,
      );
      expect(await stockOf(listingId)).toBe(2);

      const retry = await payPurchase(ctx, buyer, purchaseId, 'APRO');
      expect(retry.json<PaymentResultDto>()).toMatchObject({ purchaseStatus: 'paid' });
    },
  );

  it(
    'does not expire while pending, even past the deadline',
    {
      meta: {
        validates:
          'Una compra con pago en revisión no vence, aunque pase el plazo, y se completa si la aprueban tarde.',
      },
    },
    async () => {
      const { buyer, listingId, purchaseId, pspPaymentId } = await pendingPurchase();
      const past = new Date(ctx.app.get(Clock).now().getTime() - 60_000);
      await ctx.prisma.purchase.update({ where: { id: purchaseId }, data: { expiresAt: past } });

      await ctx.app.get(PurchaseExpiryService).expireDue();
      expect((await purchaseOf(buyer, purchaseId)).status).toBe('payment_pending');
      expect(await stockOf(listingId)).toBe(2);

      // Approved late: the reservation was kept, so the sale goes through.
      await resolveAtPsp(pspPaymentId, 'approved');
      await webhook(pspPaymentId);
      await waitFor(
        async () => (await purchaseOf(buyer, purchaseId)).status === 'paid' || undefined,
      );
    },
  );

  it(
    'expires once a late rejection leaves it unpaid past the deadline',
    {
      meta: {
        validates:
          'Si el rechazo llega después del plazo, la compra vence y el stock vuelve a la venta.',
      },
    },
    async () => {
      const { buyer, listingId, purchaseId, pspPaymentId } = await pendingPurchase();
      const past = new Date(ctx.app.get(Clock).now().getTime() - 60_000);
      await ctx.prisma.purchase.update({ where: { id: purchaseId }, data: { expiresAt: past } });
      await resolveAtPsp(pspPaymentId, 'rejected');
      await webhook(pspPaymentId);
      await waitFor(
        async () =>
          (await purchaseOf(buyer, purchaseId)).status === 'payment_rejected' || undefined,
      );

      await ctx.app.get(PurchaseExpiryService).expireDue();
      expect((await purchaseOf(buyer, purchaseId)).status).toBe('expired');
      expect(await stockOf(listingId)).toBe(3);
    },
  );

  it(
    'ignores a webhook while the PSP still says pending',
    {
      meta: {
        validates:
          'Una notificación no cambia la compra si el medio de pago todavía tiene el pago en revisión.',
      },
    },
    async () => {
      const { buyer, purchaseId, pspPaymentId } = await pendingPurchase();
      expect((await webhook(pspPaymentId)).statusCode).toBe(200);
      expect((await purchaseOf(buyer, purchaseId)).status).toBe('payment_pending');
    },
  );
});

describe('the webhook endpoint', () => {
  it(
    'refuses a wrong secret, a stale signature and a missing one',
    {
      meta: {
        validates:
          'Las notificaciones de pago falsas, viejas o sin firma se rechazan y no aprueban ninguna compra.',
      },
    },
    async () => {
      const { pspPaymentId } = await pendingPurchase();
      await resolveAtPsp(pspPaymentId, 'approved');

      const forged = await webhook(pspPaymentId, { secret: 'not-the-secret-at-all' });
      expect(forged.statusCode).toBe(401);
      expect(forged.json()).toMatchObject({ code: 'invalid_webhook_signature' });

      const stale = await webhook(pspPaymentId, { ts: Date.now() - 10 * 60_000 });
      expect(stale.statusCode).toBe(401);

      const unsigned = await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/payments/webhooks/fake-psp',
        payload: { type: 'payment', data: { id: pspPaymentId } },
      });
      expect(unsigned.statusCode).toBe(401);

      const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { pspPaymentId } });
      expect(payment.status).toBe('pending');
    },
  );

  it(
    'answers 404 for an unknown payment, so the PSP retries later',
    {
      meta: {
        validates:
          'Una notificación de un pago desconocido se responde con error, para que el medio de pago la reintente.',
      },
    },
    async () => {
      const res = await webhook(`fpsp_${randomUUID()}`);
      expect(res.statusCode).toBe(404);
    },
  );

  it(
    'acknowledges other notification types without doing anything',
    {
      meta: {
        validates:
          'Las notificaciones de otros temas se reciben sin hacer nada y sin causar error.',
      },
    },
    async () => {
      const res = await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/payments/webhooks/fake-psp',
        payload: { type: 'merchant_order', data: { id: '1' } },
      });
      expect(res.statusCode).toBe(200);
    },
  );
});

describe('installments', () => {
  it(
    'offers interest-free installments only when every item is Premium',
    {
      meta: {
        validates:
          'Las cuotas sin interés solo se ofrecen si todo lo comprado es de publicaciones Premium; si no, se rechazan antes de cobrar.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true, name: 'Installments Buyer' });
      const premium = await createListing(ctx, seller.id, {
        priceMinor: 30_000_000n, // $ 300.000: up to 6 installments
        listingType: 'premium',
      });
      const classic = await createListing(ctx, seller.id, { priceMinor: 30_000_000n });

      const withPremium = (await buyNow(ctx, buyer, { listingId: premium })).json<PurchaseDto>();
      expect(withPremium.installmentOptions.map((o) => o.count)).toEqual([1, 3, 6]);
      const six = withPremium.installmentOptions.find((o) => o.count === 6)!;
      expect(six.amount).toEqual({ amount: '5000000', currency: 'COP' });

      const withClassic = (await buyNow(ctx, buyer, { listingId: classic })).json<PurchaseDto>();
      expect(withClassic.installmentOptions.map((o) => o.count)).toEqual([1]);

      const refused = await ctx.http.inject({
        method: 'POST',
        url: `/api/v1/purchases/${withClassic.id}/payments`,
        headers: { cookie: buyer.cookie, 'idempotency-key': randomUUID() },
        payload: { ...card('APRO'), installments: 3 },
      });
      expect(refused.statusCode).toBe(422);
      expect(refused.json()).toMatchObject({ code: 'installments_not_available' });
      // Refused before charging: the purchase can still be paid.
      expect((await purchaseOf(buyer, withClassic.id)).status).toBe('pending_payment');

      const paid = await ctx.http.inject({
        method: 'POST',
        url: `/api/v1/purchases/${withPremium.id}/payments`,
        headers: { cookie: buyer.cookie, 'idempotency-key': randomUUID() },
        payload: { ...card('APRO'), installments: 6 },
      });
      expect(paid.json<PaymentResultDto>()).toMatchObject({ purchaseStatus: 'paid' });
      const payment = await ctx.prisma.payment.findFirstOrThrow({
        where: { purchaseId: withPremium.id },
      });
      expect(payment.installments).toBe(6);
      const atPsp = await (await fetch(`${PSP}/v1/payments/${payment.pspPaymentId}`)).json();
      expect(atPsp).toMatchObject({ installments: 6 });
    },
  );
});
