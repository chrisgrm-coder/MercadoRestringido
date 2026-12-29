import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { buildServer } from './server.js';
import { signWebhook } from './signature.js';

const card = { number: '4509953566233704', expiry: '11/30', securityCode: '123' };
const charge = (holderName: string) => ({
  amount: '1999900',
  currency: 'ARS',
  externalReference: 'order-1',
  card: { ...card, holderName },
});

describe('POST /v1/payments', () => {
  const app = buildServer({ logger: false });
  afterAll(() => app.close());

  it(
    'approves a charge with cardholder APRO and rejects one with OTHE',
    {
      meta: {
        validates:
          'El medio de pago simulado aprueba la tarjeta de prueba a nombre de APRO y rechaza la de OTHE.',
      },
    },
    async () => {
      const approved = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: { 'idempotency-key': 'key-approve-1' },
        payload: charge('APRO'),
      });
      expect(approved.statusCode).toBe(201);
      expect(approved.json()).toMatchObject({ status: 'approved', cardLastFour: '3704' });

      const rejected = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: { 'idempotency-key': 'key-reject-1' },
        payload: charge('OTHE'),
      });
      expect(rejected.json()).toMatchObject({ status: 'rejected' });
    },
  );

  it(
    'finds the payments of a reference',
    {
      meta: {
        validates:
          'La tienda puede preguntarle al medio de pago qué cobros hizo para una compra, aunque no le haya llegado la respuesta.',
      },
    },
    async () => {
      const search = (query: string) =>
        app.inject({ method: 'GET', url: `/v1/payments/search${query}` });
      const paid = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: { 'idempotency-key': 'key-search-1' },
        payload: { ...charge('APRO'), externalReference: 'order-search' },
      });
      expect((await search('?externalReference=order-search')).json()).toEqual({
        results: [paid.json()],
      });
      expect((await search('?externalReference=nobody')).json()).toEqual({ results: [] });
      expect((await search('')).statusCode).toBe(400);
    },
  );

  it(
    'replays the first response for a repeated idempotency key',
    {
      meta: {
        validates:
          'Repetir un cobro con el mismo identificador devuelve el pago original y no cobra de nuevo.',
      },
    },
    async () => {
      const send = () =>
        app.inject({
          method: 'POST',
          url: '/v1/payments',
          headers: { 'idempotency-key': 'key-replay-1' },
          payload: charge('APRO'),
        });
      const first = await send();
      const second = await send();
      expect(second.statusCode).toBe(200);
      expect(second.json().id).toBe(first.json().id);
    },
  );

  it(
    'requires an idempotency key',
    { meta: { validates: 'El medio de pago simulado no acepta cobros sin identificador único.' } },
    async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        payload: charge('APRO'),
      });
      expect(res.statusCode).toBe(400);
    },
  );
});

describe('pending payments and webhooks', () => {
  const secret = 'test-secret';
  const received: { headers: Record<string, string | string[] | undefined>; body: unknown }[] = [];
  let failuresLeft = 0;
  const receiver = Fastify({ logger: false });
  receiver.post('/hook', async (request, reply) => {
    if (failuresLeft > 0) {
      failuresLeft -= 1;
      return reply.status(500).send();
    }
    received.push({ headers: request.headers, body: request.body });
    return reply.status(200).send();
  });
  let app: ReturnType<typeof buildServer>;

  beforeAll(async () => {
    await receiver.listen({ port: 0, host: '127.0.0.1' });
    const { port } = receiver.server.address() as AddressInfo;
    app = buildServer({
      logger: false,
      pendingResolveMs: null,
      webhook: { url: `http://127.0.0.1:${port}/hook`, secret, retryDelaysMs: [20, 20] },
    });
  });
  afterAll(async () => {
    await app.close();
    await receiver.close();
  });
  beforeEach(() => {
    received.length = 0;
    failuresLeft = 0;
  });

  const pay = async (holder: string, key: string) =>
    (
      await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: { 'idempotency-key': key },
        payload: { ...charge(holder), installments: 6 },
      })
    ).json();

  it(
    'keeps CONT pending until resolved, then sends a signed webhook',
    {
      meta: {
        validates:
          'Un pago a nombre de CONT queda en revisión y, al resolverse, se avisa a la tienda con una notificación firmada.',
      },
    },
    async () => {
      const payment = await pay('CONT', 'key-cont-1');
      expect(payment).toMatchObject({ status: 'pending', installments: 6 });

      const resolved = await app.inject({
        method: 'POST',
        url: `/v1/sandbox/payments/${payment.id}/resolve`,
        payload: { status: 'approved' },
      });
      expect(resolved.json()).toMatchObject({ status: 'approved', statusDetail: 'accredited' });
      await vi.waitFor(() => expect(received).toHaveLength(1));

      const { headers, body } = received[0]!;
      expect(body).toMatchObject({ type: 'payment', data: { id: payment.id } });
      const ts = /ts=(\d+)/.exec(String(headers['x-signature']))![1]!;
      expect(headers['x-signature']).toBe(
        signWebhook(secret, payment.id, String(headers['x-request-id']), ts),
      );

      const fetched = await app.inject({ method: 'GET', url: `/v1/payments/${payment.id}` });
      expect(fetched.json()).toMatchObject({ status: 'approved' });
    },
  );

  it(
    'retries the webhook until the receiver accepts it',
    {
      meta: {
        validates:
          'Si la tienda no recibe la notificación de pago, el medio de pago simulado insiste hasta lograrlo.',
      },
    },
    async () => {
      failuresLeft = 2;
      const payment = await pay('CONT', 'key-cont-2');
      await app.inject({
        method: 'POST',
        url: `/v1/sandbox/payments/${payment.id}/resolve`,
        payload: { status: 'rejected' },
      });
      await vi.waitFor(() => expect(received).toHaveLength(1));
      expect(failuresLeft).toBe(0);
    },
  );

  it(
    'only resolves pending payments',
    { meta: { validates: 'No se puede cambiar el resultado de un pago que ya fue decidido.' } },
    async () => {
      const payment = await pay('APRO', 'key-apro-3');
      const res = await app.inject({
        method: 'POST',
        url: `/v1/sandbox/payments/${payment.id}/resolve`,
        payload: { status: 'rejected' },
      });
      expect(res.statusCode).toBe(409);
    },
  );

  it(
    'approves CONT on its own after the configured delay',
    { meta: { validates: 'Un pago en revisión se aprueba solo después del tiempo configurado.' } },
    async () => {
      const auto = buildServer({ logger: false, pendingResolveMs: 10 });
      const res = await auto.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: { 'idempotency-key': 'key-auto-1' },
        payload: charge('CONT'),
      });
      const id = res.json().id as string;
      await vi.waitFor(async () => {
        const fetched = await auto.inject({ method: 'GET', url: `/v1/payments/${id}` });
        expect(fetched.json().status).toBe('approved');
      });
      await auto.close();
    },
  );
});

describe('POST /v1/payments/:id/refunds', () => {
  const app = buildServer({ logger: false });
  afterAll(() => app.close());

  const approved = async (key: string) =>
    (
      await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: { 'idempotency-key': key },
        payload: charge('APRO'),
      })
    ).json();
  const refund = (paymentId: string, amount: string, key: string) =>
    app.inject({
      method: 'POST',
      url: `/v1/payments/${paymentId}/refunds`,
      headers: { 'idempotency-key': key },
      payload: { amount },
    });

  it(
    'refunds in parts, never more than was paid, and marks a full refund',
    {
      meta: {
        validates:
          'Se puede reembolsar por partes, nunca más de lo pagado; al completarse, el pago queda reembolsado.',
      },
    },
    async () => {
      const payment = await approved('key-refund-pay-1');
      expect((await refund(payment.id, '999900', 'refund-key-1')).statusCode).toBe(201);
      let current = (await app.inject({ url: `/v1/payments/${payment.id}` })).json();
      expect(current).toMatchObject({ status: 'approved', amountRefunded: '999900' });

      expect((await refund(payment.id, '1000001', 'refund-key-2')).statusCode).toBe(409);
      expect((await refund(payment.id, '1000000', 'refund-key-3')).statusCode).toBe(201);
      current = (await app.inject({ url: `/v1/payments/${payment.id}` })).json();
      expect(current).toMatchObject({ status: 'refunded', amountRefunded: '1999900' });
    },
  );

  it(
    'replays a repeated key instead of refunding twice',
    {
      meta: {
        validates:
          'Repetir un reembolso con el mismo identificador no devuelve el dinero dos veces.',
      },
    },
    async () => {
      const payment = await approved('key-refund-pay-2');
      const first = await refund(payment.id, '100', 'refund-key-replay');
      const second = await refund(payment.id, '100', 'refund-key-replay');
      expect(second.statusCode).toBe(200);
      expect(second.json().id).toBe(first.json().id);
      const current = (await app.inject({ url: `/v1/payments/${payment.id}` })).json();
      expect(current.amountRefunded).toBe('100');
    },
  );

  it(
    'refuses payments that were not approved',
    { meta: { validates: 'No se puede reembolsar un pago que fue rechazado.' } },
    async () => {
      const rejected = (
        await app.inject({
          method: 'POST',
          url: '/v1/payments',
          headers: { 'idempotency-key': 'key-refund-pay-3' },
          payload: charge('OTHE'),
        })
      ).json();
      expect((await refund(rejected.id, '100', 'refund-key-4')).statusCode).toBe(409);
    },
  );
});

describe('POST /v1/payouts', () => {
  const app = buildServer({ logger: false });
  afterAll(() => app.close());
  const payout = (key: string, number: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/payouts',
      headers: { 'idempotency-key': key },
      payload: {
        amount: '5000000',
        currency: 'COP',
        externalReference: 'withdrawal-1',
        account: {
          bank: 'Banco Cordillera',
          type: 'savings',
          number,
          holderName: 'Bodega Tech Corner',
          documentNumber: '900555010',
        },
      },
    });

  it(
    'pays once per key and refuses accounts ending in 0000',
    {
      meta: {
        validates:
          'El banco simulado envía cada retiro una sola vez y rechaza las cuentas terminadas en 0000.',
      },
    },
    async () => {
      const first = await payout('payout-key-1', '24011223344');
      expect(first.statusCode).toBe(201);
      expect(first.json()).toMatchObject({ status: 'paid', accountLastFour: '3344' });
      expect(first.body).not.toContain('24011223344');
      const again = await payout('payout-key-1', '24011223344');
      expect(again.statusCode).toBe(200);
      expect(again.json().id).toBe(first.json().id);

      const refused = await payout('payout-key-2', '24011220000');
      expect(refused.json()).toMatchObject({ status: 'rejected', statusDetail: 'invalid_account' });
      expect((await payout('payout-key-3', '123')).statusCode).toBe(400);
    },
  );
});

describe('restarting with a state file', () => {
  it(
    'remembers payments, can refund them and settles the pending ones',
    {
      meta: {
        validates:
          'Si el medio de pago simulado se reinicia, recuerda los cobros: se pueden reembolsar, no se repiten y los pendientes terminan aprobándose.',
      },
    },
    async () => {
      const folder = mkdtempSync(join(tmpdir(), 'fake-psp-'));
      const options = {
        logger: false,
        stateFile: join(folder, 'nested', 'state.json'),
        pendingResolveMs: 50,
      };
      const pay = (app: ReturnType<typeof buildServer>, key: string, holder: string) =>
        app.inject({
          method: 'POST',
          url: '/v1/payments',
          headers: { 'idempotency-key': key },
          payload: charge(holder),
        });
      try {
        const before = buildServer({ ...options, pendingResolveMs: null });
        const paid = (await pay(before, 'restart-key-1', 'APRO')).json();
        const pending = (await pay(before, 'restart-key-2', 'CONT')).json();
        await before.close();

        const after = buildServer(options);
        expect((await pay(after, 'restart-key-1', 'APRO')).json().id).toBe(paid.id);
        const refund = await after.inject({
          method: 'POST',
          url: `/v1/payments/${paid.id}/refunds`,
          headers: { 'idempotency-key': 'restart-refund-1' },
          payload: { amount: '1999900' },
        });
        expect(refund.statusCode).toBe(201);
        await vi.waitFor(async () => {
          const now = await after.inject(`/v1/payments/${pending.id}`);
          expect(now.json().status).toBe('approved');
        });
        await after.close();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  );
});
