import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app.factory.js';
import { ClockAuditHandler } from '../src/modules/system/application/clock-audit.handler.js';
import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import { Mailer } from '../src/shared/mail/mailer.js';
import type { MemoryMailer } from '../src/shared/mail/memory-mailer.js';

let app: NestFastifyApplication;
let http: FastifyInstance;

beforeAll(async () => {
  app = await createApp({ silent: true });
  await app.init();
  http = app.getHttpAdapter().getInstance();
  await http.ready();
});

afterAll(async () => {
  await app?.close();
});

async function waitFor<T>(probe: () => T | undefined, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = probe();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for condition');
}

describe('system', () => {
  it(
    'reports health with the database up',
    {
      meta: {
        validates: 'El sistema informa que está funcionando y conectado a su base de datos.',
      },
    },
    async () => {
      const res = await http.inject({ method: 'GET', url: '/api/health' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ status: 'ok', info: { database: { status: 'up' } } });
      expect(res.headers['x-request-id']).toBeTruthy();
    },
  );

  it(
    'returns RFC 9457 problem details for unknown routes',
    {
      meta: {
        validates:
          'Una dirección que no existe responde con un error claro y un número de solicitud para rastrearlo.',
      },
    },
    async () => {
      const res = await http.inject({
        method: 'GET',
        url: '/api/v1/nope',
        headers: { 'x-request-id': 'req-123' },
      });
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json()).toMatchObject({
        status: 404,
        instance: '/api/v1/nope',
        requestId: 'req-123',
      });
    },
  );

  it(
    'validates bodies with Zod and answers 422',
    {
      meta: {
        validates: 'Una solicitud con datos incompletos se rechaza con un error de validación.',
      },
    },
    async () => {
      const res = await http.inject({
        method: 'POST',
        url: '/api/v1/system/clock/advance',
        payload: {},
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'validation_failed' });
    },
  );

  it(
    'serves the OpenAPI document',
    {
      meta: {
        validates: 'La documentación técnica de la API está publicada e incluye sus servicios.',
      },
    },
    async () => {
      const res = await http.inject({ method: 'GET', url: '/docs/openapi.json' });
      expect(res.statusCode).toBe(200);
      expect(res.json().paths).toHaveProperty('/api/v1/system/clock/advance');
    },
  );
});

describe('simulated clock + transactional outbox', () => {
  it(
    'advances the clock and delivers the event to its handler through pg-boss',
    {
      meta: {
        validates:
          'El reloj simulado se puede adelantar para pruebas, y el resto del sistema se entera del cambio.',
      },
    },
    async () => {
      const res = await http.inject({
        method: 'POST',
        url: '/api/v1/system/clock/advance',
        payload: { byDays: 2 },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().offsetMs).toBe(2 * 24 * 3_600_000);

      await app.get(OutboxRelay).relayBatch();
      const handler = app.get(ClockAuditHandler);
      const event = await waitFor(() => handler.lastHandled);
      expect(event.type).toBe('platform.clock_advanced');
      expect(event.payload.offsetMs).toBe(2 * 24 * 3_600_000);

      const reset = await http.inject({
        method: 'POST',
        url: '/api/v1/system/clock/advance',
        payload: { reset: true },
      });
      expect(reset.json().offsetMs).toBe(0);
    },
  );

  it(
    'sends test emails through the mailer port',
    {
      meta: {
        validates:
          'Se puede enviar un correo de prueba para comprobar que el envío de correos funciona.',
      },
    },
    async () => {
      const res = await http.inject({
        method: 'POST',
        url: '/api/v1/system/test-email',
        payload: { to: 'dev@example.com' },
      });
      expect(res.statusCode).toBe(202);
      const mailer = app.get(Mailer) as MemoryMailer;
      expect(mailer.sent.at(-1)).toMatchObject({ to: 'dev@example.com' });
    },
  );
});

describe('identity (Better Auth)', () => {
  const credentials = {
    email: 'buyer@example.com',
    password: 'correct-horse-42',
    name: 'Test Buyer',
  };
  const origin = { origin: 'http://localhost:3000' };

  it(
    'rejects /me without a session',
    { meta: { validates: 'Sin iniciar sesión no se pueden ver los datos de la cuenta.' } },
    async () => {
      const res = await http.inject({ method: 'GET', url: '/api/v1/me' });
      expect(res.statusCode).toBe(401);
    },
  );

  it(
    'signs up, signs in and resolves the session cookie',
    {
      meta: {
        validates:
          'Una persona puede crear su cuenta, iniciar sesión y ver sus datos; empieza con rol de comprador y recibe un correo.',
      },
    },
    async () => {
      const signUp = await http.inject({
        method: 'POST',
        url: '/api/auth/sign-up/email',
        headers: origin,
        payload: credentials,
      });
      expect(signUp.statusCode).toBe(200);

      const signIn = await http.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        headers: origin,
        payload: { email: credentials.email, password: credentials.password },
      });
      expect(signIn.statusCode).toBe(200);
      const setCookie = signIn.headers['set-cookie'];
      const cookies = (Array.isArray(setCookie) ? setCookie : [setCookie ?? '']).map(
        (c) => c.split(';')[0],
      );
      expect(cookies.join('; ')).toContain('session_token');

      const me = await http.inject({
        method: 'GET',
        url: '/api/v1/me',
        headers: { cookie: cookies.join('; ') },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ email: credentials.email, roles: ['buyer'] });

      const mailer = app.get(Mailer) as MemoryMailer;
      await waitFor(() => mailer.sent.find((m) => m.to === credentials.email));
    },
  );

  it(
    'rejects a wrong password',
    { meta: { validates: 'No se puede iniciar sesión con una contraseña incorrecta.' } },
    async () => {
      const res = await http.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        headers: origin,
        payload: { email: credentials.email, password: 'wrong-password' },
      });
      expect(res.statusCode).toBe(401);
    },
  );
});
