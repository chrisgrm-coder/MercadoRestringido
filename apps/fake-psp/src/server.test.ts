import { buildServer } from './server.js';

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
