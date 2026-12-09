import type { AddressInfo } from 'node:net';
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

  it('approves APRO and rejects OTHE', async () => {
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
  });

  it('replays the first response for a repeated idempotency key', async () => {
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
  });

  it('requires an idempotency key', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/payments', payload: charge('APRO') });
    expect(res.statusCode).toBe(400);
  });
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

  it('keeps CONT pending until resolved, then sends a signed webhook', async () => {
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
  });

  it('retries the webhook until the receiver accepts it', async () => {
    failuresLeft = 2;
    const payment = await pay('CONT', 'key-cont-2');
    await app.inject({
      method: 'POST',
      url: `/v1/sandbox/payments/${payment.id}/resolve`,
      payload: { status: 'rejected' },
    });
    await vi.waitFor(() => expect(received).toHaveLength(1));
    expect(failuresLeft).toBe(0);
  });

  it('only resolves pending payments', async () => {
    const payment = await pay('APRO', 'key-apro-3');
    const res = await app.inject({
      method: 'POST',
      url: `/v1/sandbox/payments/${payment.id}/resolve`,
      payload: { status: 'rejected' },
    });
    expect(res.statusCode).toBe(409);
  });

  it('approves CONT on its own after the configured delay', async () => {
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
  });
});
