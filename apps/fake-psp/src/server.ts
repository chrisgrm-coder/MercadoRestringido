import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { signWebhook } from './signature.js';
import { outcomeFor, TEST_CARD_OUTCOMES } from './test-cards.js';

const MAX_INSTALLMENTS = 36;

const ChargeSchema = z.object({
  /** Integer minor units, as a string. */
  amount: z.string().regex(/^\d+$/),
  currency: z.string().length(3),
  externalReference: z.string().min(1).max(100),
  description: z.string().max(200).optional(),
  installments: z.number().int().min(1).max(MAX_INSTALLMENTS).default(1),
  card: z.object({
    number: z.string().regex(/^\d{13,19}$/),
    holderName: z.string().min(1).max(60),
    expiry: z.string().regex(/^\d{2}\/\d{2}$/),
    securityCode: z.string().regex(/^\d{3,4}$/),
  }),
});

const ResolveSchema = z.object({ status: z.enum(['approved', 'rejected']) });

const RefundSchema = z.object({
  /** Integer minor units, as a string: part or all of what is left. */
  amount: z.string().regex(/^[1-9]\d*$/),
});

const PayoutSchema = z.object({
  amount: z.string().regex(/^[1-9]\d*$/),
  currency: z.string().length(3),
  externalReference: z.string().min(1).max(100),
  account: z.object({
    bank: z.string().min(1).max(80),
    type: z.enum(['savings', 'checking']),
    number: z.string().regex(/^\d{8,16}$/),
    holderName: z.string().min(1).max(80),
    documentNumber: z.string().min(1).max(20),
  }),
});

/** Account numbers with this ending are refused by "the bank". */
const REJECTED_ACCOUNT_ENDING = '0000';

/** `refunded`: all of it was given back (a partial refund keeps `approved`). */
export type PaymentStatus = 'approved' | 'pending' | 'rejected' | 'refunded';

export interface ChargeResponse {
  id: string;
  status: PaymentStatus;
  statusDetail: string;
  amount: string;
  currency: string;
  externalReference: string;
  installments: number;
  /** Minor units given back so far. */
  amountRefunded: string;
  cardLastFour: string;
  dateCreated: string;
  dateLastUpdated: string;
}

export interface RefundResponse {
  id: string;
  paymentId: string;
  amount: string;
  status: 'approved';
  dateCreated: string;
}

export interface PayoutResponse {
  id: string;
  status: 'paid' | 'rejected';
  statusDetail: string;
  amount: string;
  currency: string;
  externalReference: string;
  accountLastFour: string;
  dateCreated: string;
}

/** Everything the simulator remembers, by idempotency key. */
interface State {
  payments: [string, ChargeResponse][];
  refunds: [string, RefundResponse][];
  payouts: [string, PayoutResponse][];
}

export interface WebhookOptions {
  /** Where payment notifications are POSTed (the API's webhook endpoint). */
  url: string;
  /** Shared secret for the `x-signature` HMAC. */
  secret: string;
  /** Delays before each retry when the receiver does not answer 2xx. */
  retryDelaysMs?: number[];
}

export interface ServerOptions {
  logger?: boolean;
  /** Without it, payments still settle but nobody is notified. */
  webhook?: WebhookOptions;
  /**
   * How long a `CONT` payment stays pending before the simulator approves it on its own.
   * `null` keeps it pending until someone resolves it (tests, or the buttons on `/`).
   */
  pendingResolveMs?: number | null;
  /** JSON file where payments survive a restart. Without it, they live in memory (tests). */
  stateFile?: string | undefined;
}

const DEFAULT_RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000];

/**
 * Fake payment service provider, modelled after Mercado Pago.
 *
 * - `POST /v1/payments` charges a card and answers with its status, chosen by the cardholder
 *   name (see test-cards.ts). It honours `Idempotency-Key`: the same key always returns the
 *   first response and never charges twice.
 * - `CONT` answers `pending`; the payment is approved later (after `pendingResolveMs`, or from
 *   the sandbox endpoints) and the change is announced by a signed webhook
 *   (`{ type: 'payment', action: 'payment.updated', data: { id } }`, see signature.ts),
 *   retried with backoff until the receiver answers 2xx.
 * - `GET /v1/payments/search?externalReference=` lists the payments of a reference.
 * - `GET /v1/payments/:id` is the source of truth a receiver reads after a webhook.
 * - `POST /v1/payouts` sends money to a bank account, idempotent too; account numbers ending in
 *   `0000` are rejected.
 */
export function buildServer(options: ServerOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? true });
  const { stateFile } = options;
  const saved: State =
    stateFile && existsSync(stateFile)
      ? (JSON.parse(readFileSync(stateFile, 'utf8')) as State)
      : { payments: [], refunds: [], payouts: [] };
  const byIdempotencyKey = new Map(saved.payments);
  const byId = new Map([...byIdempotencyKey.values()].map((payment) => [payment.id, payment]));
  const refundsByKey = new Map(saved.refunds);
  const payoutsByKey = new Map(saved.payouts);
  /** After every change, and before answering: a crash never forgets a charge. */
  const save = (): void => {
    if (!stateFile) return;
    const state: State = {
      payments: [...byIdempotencyKey],
      refunds: [...refundsByKey],
      payouts: [...payoutsByKey],
    };
    mkdirSync(dirname(stateFile), { recursive: true });
    writeFileSync(`${stateFile}.tmp`, JSON.stringify(state));
    renameSync(`${stateFile}.tmp`, stateFile);
  };
  const timers = new Set<NodeJS.Timeout>();
  const retryDelays = options.webhook?.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const pendingResolveMs =
    options.pendingResolveMs === undefined ? 15_000 : options.pendingResolveMs;

  const later = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  app.addHook('onClose', async () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  });

  const notify = (payment: ChargeResponse, attempt = 0): void => {
    const webhook = options.webhook;
    if (!webhook) return;
    const requestId = randomUUID();
    const ts = Date.now().toString();
    const body = {
      id: `evt_${randomUUID()}`,
      type: 'payment',
      action: 'payment.updated',
      liveMode: false,
      dateCreated: new Date().toISOString(),
      data: { id: payment.id },
    };
    fetch(webhook.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-request-id': requestId,
        'x-signature': signWebhook(webhook.secret, payment.id, requestId, ts),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
      .then((response) => {
        if (!response.ok) throw new Error(`receiver answered ${response.status}`);
      })
      .catch((error: unknown) => {
        const delay = retryDelays[attempt];
        app.log.warn({ paymentId: payment.id, attempt, error: String(error) }, 'webhook failed');
        if (delay !== undefined) later(delay, () => notify(payment, attempt + 1));
      });
  };

  const resolve = (payment: ChargeResponse, status: 'approved' | 'rejected'): void => {
    payment.status = status;
    payment.statusDetail = status === 'approved' ? 'accredited' : 'cc_rejected_other_reason';
    payment.dateLastUpdated = new Date().toISOString();
    save();
    notify(payment);
  };
  const resolveLater = (payment: ChargeResponse): void => {
    if (payment.status !== 'pending' || pendingResolveMs === null) return;
    later(pendingResolveMs, () => {
      if (payment.status === 'pending') resolve(payment, 'approved');
    });
  };
  // Payments that were pending when the simulator stopped go on.
  for (const payment of byId.values()) resolveLater(payment);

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
    const { card, amount, currency, externalReference, installments } = parsed.data;
    const outcome = outcomeFor(card.holderName);
    const now = new Date().toISOString();
    const payment: ChargeResponse = {
      id: `fpsp_${randomUUID()}`,
      status: outcome.status,
      statusDetail: outcome.statusDetail,
      amount,
      currency,
      externalReference,
      installments,
      amountRefunded: '0',
      cardLastFour: card.number.slice(-4),
      dateCreated: now,
      dateLastUpdated: now,
    };
    byIdempotencyKey.set(key, payment);
    byId.set(payment.id, payment);
    save();
    resolveLater(payment);
    return reply.status(201).send(payment);
  });

  // Mercado Pago's GET /v1/payments/search: how a shop finds a charge whose answer it lost.
  app.get<{ Querystring: { externalReference?: string } }>(
    '/v1/payments/search',
    async (request, reply) => {
      const { externalReference } = request.query;
      if (!externalReference) return reply.status(400).send({ error: 'invalid_request' });
      return {
        results: [...byId.values()].filter((p) => p.externalReference === externalReference),
      };
    },
  );

  app.get<{ Params: { id: string } }>('/v1/payments/:id', async (request, reply) => {
    const payment = byId.get(request.params.id);
    if (!payment) return reply.status(404).send({ error: 'payment_not_found' });
    return payment;
  });

  // Refunds (Mercado Pago's POST /v1/payments/:id/refunds): idempotent by key, never more
  // than what was paid.
  app.post<{ Params: { id: string } }>('/v1/payments/:id/refunds', async (request, reply) => {
    const key = request.headers['idempotency-key'];
    if (typeof key !== 'string' || key.length < 8 || key.length > 128) {
      return reply.status(400).send({ error: 'idempotency_key_required' });
    }
    const previous = refundsByKey.get(key);
    if (previous) return reply.status(200).send(previous);
    const payment = byId.get(request.params.id);
    if (!payment) return reply.status(404).send({ error: 'payment_not_found' });
    const parsed = RefundSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_request' });
    if (payment.status !== 'approved') {
      return reply.status(409).send({ error: 'payment_not_refundable' });
    }
    const amount = BigInt(parsed.data.amount);
    const refunded = BigInt(payment.amountRefunded) + amount;
    if (refunded > BigInt(payment.amount)) {
      return reply.status(409).send({ error: 'refund_exceeds_payment' });
    }
    payment.amountRefunded = refunded.toString();
    if (refunded === BigInt(payment.amount)) payment.status = 'refunded';
    payment.dateLastUpdated = new Date().toISOString();
    const refund: RefundResponse = {
      id: `fpsr_${randomUUID()}`,
      paymentId: payment.id,
      amount: amount.toString(),
      status: 'approved',
      dateCreated: payment.dateLastUpdated,
    };
    refundsByKey.set(key, refund);
    save();
    return reply.status(201).send(refund);
  });

  // Payouts: money out, to a bank account. One per key, like charges and refunds.
  app.post('/v1/payouts', async (request, reply) => {
    const key = request.headers['idempotency-key'];
    if (typeof key !== 'string' || key.length < 8 || key.length > 128) {
      return reply.status(400).send({ error: 'idempotency_key_required' });
    }
    const previous = payoutsByKey.get(key);
    if (previous) return reply.status(200).send(previous);
    const parsed = PayoutSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_request' });
    const { amount, currency, externalReference, account } = parsed.data;
    const rejected = account.number.endsWith(REJECTED_ACCOUNT_ENDING);
    const payout: PayoutResponse = {
      id: `fpso_${randomUUID()}`,
      status: rejected ? 'rejected' : 'paid',
      statusDetail: rejected ? 'invalid_account' : 'accredited',
      amount,
      currency,
      externalReference,
      accountLastFour: account.number.slice(-4),
      dateCreated: new Date().toISOString(),
    };
    payoutsByKey.set(key, payout);
    save();
    return reply.status(201).send(payout);
  });

  // Sandbox only: settle a pending payment now (tests and the buttons on `/`).
  app.post<{ Params: { id: string } }>(
    '/v1/sandbox/payments/:id/resolve',
    async (request, reply) => {
      const payment = byId.get(request.params.id);
      if (!payment) return reply.status(404).send({ error: 'payment_not_found' });
      const parsed = ResolveSchema.safeParse(request.body);
      if (!parsed.success) return reply.status(400).send({ error: 'invalid_request' });
      if (payment.status !== 'pending') return reply.status(409).send({ error: 'not_pending' });
      resolve(payment, parsed.data.status);
      return payment;
    },
  );

  // The page's buttons post plain HTML forms.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, _body, done) => done(null, {}),
  );
  app.post<{ Params: { id: string; action: string } }>(
    '/sandbox/payments/:id/:action',
    async (request, reply) => {
      const payment = byId.get(request.params.id);
      const status = { approve: 'approved', reject: 'rejected' } as const;
      const next = status[request.params.action as keyof typeof status];
      if (payment && next && payment.status === 'pending') resolve(payment, next);
      return reply.redirect('/', 303);
    },
  );

  app.get('/', async (_request, reply) => {
    const rows = Object.entries(TEST_CARD_OUTCOMES)
      .map(
        ([holder, o]) =>
          `<tr><td><code>${holder}</code></td><td>${o.status}</td><td>${o.statusDetail}</td></tr>`,
      )
      .join('');
    const pending = [...byId.values()].filter((p) => p.status === 'pending');
    const pendingRows = pending
      .map(
        (p) =>
          `<tr><td><code>${escapeHtml(p.id)}</code></td><td>${escapeHtml(p.externalReference)}</td>` +
          `<td>${escapeHtml(p.amount)} ${escapeHtml(p.currency)} (minor units)</td><td>` +
          `<form method="post" action="/sandbox/payments/${encodeURIComponent(p.id)}/approve" style="display:inline"><button>Approve</button></form> ` +
          `<form method="post" action="/sandbox/payments/${encodeURIComponent(p.id)}/reject" style="display:inline"><button>Reject</button></form>` +
          `</td></tr>`,
      )
      .join('');
    const auto =
      pendingResolveMs === null
        ? 'They stay pending until you approve or reject them here.'
        : `They are approved on their own after ${Math.round(pendingResolveMs / 1000)} s, or here first.`;
    return reply.type('text/html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Fake PSP</title></head>
<body style="font-family: system-ui; max-width: 860px; margin: 40px auto">
  <h1>Fake payment service provider</h1>
  <p>Simulated payments for MercadoRestringido. Nothing here moves real money.</p>
  <h2>Test cardholder names</h2>
  <p>Use any 13–19 digit card number, any future expiry and any security code. The
  cardholder name decides the outcome:</p>
  <table border="1" cellpadding="6"><tr><th>Holder</th><th>Status</th><th>Detail</th></tr>${rows}</table>
  <h2>Test bank accounts</h2>
  <p>Withdrawals to an account number ending in <code>0000</code> are rejected; any other is paid.</p>
  <h2>Pending payments</h2>
  <p>${auto} Each change is sent to the shop as a signed webhook.</p>
  ${
    pending.length === 0
      ? '<p>None right now.</p>'
      : `<table border="1" cellpadding="6"><tr><th>Payment</th><th>Reference</th><th>Amount</th><th></th></tr>${pendingRows}</table>`
  }
</body></html>`);
  });

  return app;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}
