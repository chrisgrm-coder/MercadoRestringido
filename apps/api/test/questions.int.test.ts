import { randomUUID } from 'node:crypto';
import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
  createListing,
  signUp,
  startTestApp,
  type TestContext,
  type TestUser,
  waitFor,
} from './helpers.js';

let ctx: TestContext;
let seller: TestUser;
let buyer: TestUser;
let listingId: string;

beforeAll(async () => {
  ctx = await startTestApp();
  seller = await signUp(ctx, { verified: true, name: 'Question Seller' });
  buyer = await signUp(ctx, { verified: true, name: 'Question Buyer' });
  listingId = await createListing(ctx, seller.id, { title: 'Bicicleta urbana' });
});

afterAll(async () => {
  await ctx?.app.close();
});

const ask = (user: TestUser | null, text: string, id = listingId) =>
  ctx.http.inject({
    method: 'POST',
    url: `/api/v1/listings/${id}/questions`,
    headers: user ? { cookie: user.cookie } : {},
    payload: { text },
  });

const answer = (user: TestUser, questionId: string, text: string) =>
  ctx.http.inject({
    method: 'POST',
    url: `/api/v1/questions/${questionId}/answer`,
    headers: { cookie: user.cookie },
    payload: { text },
  });

describe('asking', () => {
  it(
    'needs a session and a verified email',
    {
      meta: {
        validates:
          'Para preguntar al vendedor hay que iniciar sesión y haber confirmado el e-mail.',
      },
    },
    async () => {
      expect((await ask(null, '¿Viene armada?')).statusCode).toBe(401);
      const unverified = await signUp(ctx);
      const res = await ask(unverified, '¿Viene armada?');
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('email_not_verified');
    },
  );

  it(
    'rejects contact details, own listings and unknown listings',
    {
      meta: {
        validates:
          'No se puede preguntar con datos de contacto, en una publicación propia ni en una que no existe.',
      },
    },
    async () => {
      const contact = await ask(buyer, 'Escríbeme al 300 123 4567');
      expect(contact.statusCode).toBe(422);
      expect(contact.json().code).toBe('contact_info_not_allowed');

      const own = await ask(seller, '¿Alguien la quiere?');
      expect(own.json().code).toBe('cannot_ask_own_listing');

      const unknown = await ask(buyer, '¿Hay stock?', randomUUID());
      expect(unknown.statusCode).toBe(404);
    },
  );

  it(
    'limits the unanswered questions of one buyer on one listing',
    {
      meta: {
        validates:
          'Un comprador puede tener máximo 5 preguntas sin responder en una misma publicación.',
      },
    },
    async () => {
      const flooder = await signUp(ctx, { verified: true });
      for (let i = 1; i <= 5; i++) {
        expect((await ask(flooder, `¿Pregunta número ${i}?`)).statusCode).toBe(201);
      }
      const sixth = await ask(flooder, '¿Una más?');
      expect(sixth.statusCode).toBe(409);
      expect(sixth.json().code).toBe('too_many_questions');
    },
  );
});

describe('answering', () => {
  it(
    'lets only the seller answer, once, and emails both sides',
    {
      timeout: 60_000,
      meta: {
        validates:
          'Solo el vendedor puede responder, una vez y sin datos de contacto; se avisa por correo y no se muestra quién preguntó.',
      },
    },
    async () => {
      const asked = await ask(buyer, '¿Tiene cambios de 21 velocidades?');
      expect(asked.statusCode).toBe(201);
      const questionId = asked.json().id as string;

      // The seller sees it in the inbox, oldest unanswered first.
      const inbox = await ctx.http.inject({
        method: 'GET',
        url: '/api/v1/me/questions/received',
        headers: { cookie: seller.cookie },
      });
      expect(inbox.json().items.map((q: { id: string }) => q.id)).toContain(questionId);
      expect(inbox.json().items[0]).toMatchObject({ listingId, listingTitle: 'Bicicleta urbana' });

      // Someone else's question looks like it does not exist.
      expect((await answer(buyer, questionId, 'Sí, claro que sí.')).statusCode).toBe(404);
      expect((await answer(seller, questionId, 'Visita www.mitienda.co')).json().code).toBe(
        'contact_info_not_allowed',
      );

      const answered = await answer(seller, questionId, 'Sí, tiene 21 velocidades Shimano.');
      expect(answered.statusCode).toBe(200);
      expect(answered.json()).toMatchObject({ answer: 'Sí, tiene 21 velocidades Shimano.' });
      const again = await answer(seller, questionId, 'Lo confirmo, 21 velocidades.');
      expect(again.json().code).toBe('question_already_answered');

      // Public list: newest first, without who asked.
      const list = await ctx.http.inject({
        method: 'GET',
        url: `/api/v1/listings/${listingId}/questions`,
      });
      expect(list.statusCode).toBe(200);
      const item = list.json().items.find((q: { id: string }) => q.id === questionId);
      expect(item).toEqual({
        id: questionId,
        text: '¿Tiene cambios de 21 velocidades?',
        answer: 'Sí, tiene 21 velocidades Shimano.',
        createdAt: expect.any(String),
        answeredAt: expect.any(String),
      });
      expect(list.body).not.toContain(buyer.id);

      await ctx.app.get(OutboxRelay).relayBatch();
      await waitFor(() => ctx.mailer.sent.find((m) => m.to === seller.email), 25_000);
      const toBuyer = await waitFor(
        () =>
          ctx.mailer.sent.find((m) => m.to === buyer.email && m.subject.includes('Respondieron')),
        25_000,
      );
      expect(toBuyer.text).toContain('21 velocidades Shimano');
    },
  );
});
