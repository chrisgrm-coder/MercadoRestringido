import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { outcomeFor, TEST_CARD_OUTCOMES } from './test-cards.js';

const ChargeSchema = z.object({
  /** Integer minor units, as a string. */
  amount: z.string().regex(/^\d+$/),
  currency: z.string().length(3),
  externalReference: z.string().min(1).max(100),
  description: z.string().max(200).optional(),
  card: z.object({
    number: z.string().regex(/^\d{13,19}$/),
    holderName: z.string().min(1).max(60),
    expiry: z.string().regex(/^\d{2}\/\d{2}$/),
    securityCode: z.string().regex(/^\d{3,4}$/),
  }),
});

export interface ChargeResponse {
  id: string;
  status: 'approved' | 'pending' | 'rejected';
  statusDetail: string;
  amount: string;
  currency: string;
  externalReference: string;
  cardLastFour: string;
}

/**
 * Fake payment service provider.
 *
 * v0.1 offers a synchronous charge: `POST /v1/payments` answers with the final outcome,
 * chosen by the cardholder name (see test-cards.ts). It honours `Idempotency-Key`: the
 * same key always returns the first response and never charges twice.
 * The payments module later adds hosted checkout, installments, refunds and signed webhooks.
 */
export function buildServer(options: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? true });
  // In-memory on purpose: the simulator forgets everything on restart, like a sandbox.
  const byIdempotencyKey = new Map<string, ChargeResponse>();

  app.get('/health', async () => ({ status: 'ok', service: 'fake-psp' }));

  app.post('/v1/payments', async (request, reply) => {
    const key = request.headers['idempotency-key'];
    if (typeof key !== 'string' || key.length < 8 || key.length > 128) {
      return reply.status(400).send({ error: 'idempotency_key_required' });
    }
    const previous = byIdempotencyKey.get(key);
    if (previous) return reply.status(200).send(previous);

    const parsed = ChargeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'invalid_request', issues: parsed.error.issues });
    }
    const { card, amount, currency, externalReference } = parsed.data;
    const outcome = outcomeFor(card.holderName);
    const response: ChargeResponse = {
      id: `fpsp_${randomUUID()}`,
      status: outcome.status,
      statusDetail: outcome.statusDetail,
      amount,
      currency,
      externalReference,
      cardLastFour: card.number.slice(-4),
    };
    byIdempotencyKey.set(key, response);
    return reply.status(201).send(response);
  });

  app.get('/', async (_request, reply) => {
    const rows = Object.entries(TEST_CARD_OUTCOMES)
      .map(
        ([holder, o]) =>
          `<tr><td><code>${holder}</code></td><td>${o.status}</td><td>${o.statusDetail}</td></tr>`,
      )
      .join('');
    return reply.type('text/html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Fake PSP</title></head>
<body style="font-family: system-ui; max-width: 720px; margin: 40px auto">
  <h1>Fake payment service provider</h1>
  <p>Simulated payments for MercadoRestringido. Nothing here moves real money.</p>
  <h2>Test cardholder names</h2>
  <p>Use any 13–19 digit card number, any future expiry and any security code. The
  cardholder name decides the outcome:</p>
  <table border="1" cellpadding="6"><tr><th>Holder</th><th>Status</th><th>Detail</th></tr>${rows}</table>
</body></html>`);
  });

  return app;
}
