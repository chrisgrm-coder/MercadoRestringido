import Fastify, { type FastifyInstance } from 'fastify';
import { TEST_CARD_OUTCOMES } from './test-cards.js';

/**
 * Phase 0 skeleton of the fake PSP. Module 7 (payments) adds: preferences with
 * Idempotency-Key, the hosted checkout page, installments, refunds and HMAC-signed
 * webhooks with retries and deliberate duplicates.
 */
export function buildServer(options: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? true });

  app.get('/health', async () => ({ status: 'ok', service: 'fake-psp' }));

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
  <table border="1" cellpadding="6"><tr><th>Holder</th><th>Status</th><th>Detail</th></tr>${rows}</table>
</body></html>`);
  });

  return app;
}
