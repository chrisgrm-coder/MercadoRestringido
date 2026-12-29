import { randomUUID } from 'node:crypto';
import type { ConversationDto, MessageDto, PurchaseDto } from '@mr/contracts';
import {
  buyNow,
  createListing,
  payPurchase,
  signUp,
  startTestApp,
  type TestContext,
  type TestUser,
  waitFor,
} from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await startTestApp();
});

afterAll(async () => {
  await ctx?.app.close();
});

const send = (user: TestUser | null, packId: string, text: string) =>
  ctx.http.inject({
    method: 'POST',
    url: `/api/v1/packs/${packId}/messages`,
    headers: user ? { cookie: user.cookie } : {},
    payload: { text },
  });

const read = (user: TestUser, packId: string) =>
  ctx.http.inject({ url: `/api/v1/packs/${packId}/messages`, headers: { cookie: user.cookie } });

/** A purchase of "Silla ergonómica" from a new seller; paid unless told otherwise. */
async function pack(paid = true) {
  const seller = await signUp(ctx, { verified: true, name: 'Chat Seller' });
  const buyer = await signUp(ctx, { verified: true, name: 'Chat Buyer' });
  const listingId = await createListing(ctx, seller.id, { title: 'Silla ergonómica' });
  const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
  if (paid) expect((await payPurchase(ctx, buyer, purchase.id, 'APRO')).statusCode).toBe(200);
  const packId = purchase.packs[0]!.id;
  const orderId = purchase.packs[0]!.orders[0]!.id;
  return { seller, buyer, packId, orderId };
}

describe('post-sale messages', () => {
  it(
    'lets the buyer and the seller talk, and tells them when they are read',
    {
      meta: {
        validates:
          'Después de pagar, comprador y vendedor se escriben en la compra; quien recibe ve el mensaje y al leerlo, quien lo envió lo ve como leído.',
      },
    },
    async () => {
      const { seller, buyer, packId } = await pack();
      const sent = await send(buyer, packId, '¿Me la puedes enviar mañana temprano?');
      expect(sent.statusCode, sent.body).toBe(201);
      expect(sent.json<MessageDto>()).toMatchObject({ mine: true, masked: false, readAt: null });
      expect((await send(seller, packId, 'Claro, sale mañana a primera hora.')).statusCode).toBe(
        201,
      );

      const sellerView = (await read(seller, packId)).json<ConversationDto>();
      expect(sellerView.messages.map((m) => [m.mine, m.text])).toEqual([
        [false, '¿Me la puedes enviar mañana temprano?'],
        [true, 'Claro, sale mañana a primera hora.'],
      ]);
      // The seller read the buyer's message: the buyer sees it read, theirs is still unread.
      const buyerView = (await read(buyer, packId)).json<ConversationDto>();
      expect(buyerView.messages[0]!.readAt).not.toBeNull();
      const again = (await read(seller, packId)).json<ConversationDto>();
      expect(again.messages[1]!.readAt).not.toBeNull();
    },
  );

  it(
    'masks contact details instead of refusing the message',
    {
      meta: {
        validates:
          'Si alguien escribe un teléfono o un e-mail en un mensaje, el mensaje se envía con esos datos ocultos (***).',
      },
    },
    async () => {
      const { buyer, packId } = await pack();
      const res = await send(buyer, packId, 'Llámame al 300 123 4567 cuando llegues');
      expect(res.json<MessageDto>()).toMatchObject({
        text: 'Llámame al *** cuando llegues',
        masked: true,
      });
    },
  );

  it(
    'notifies the other side in the bell and by e-mail',
    {
      meta: {
        validates:
          'Cada mensaje nuevo le llega a la otra parte como notificación (con enlace a la conversación) y por e-mail.',
      },
    },
    async () => {
      const { seller, buyer, packId, orderId } = await pack();
      await send(buyer, packId, '¿Viene con factura?');

      const notification = await waitFor(() =>
        ctx.prisma.notification
          .findFirst({ where: { userId: seller.id, type: 'message_received' } })
          .then((row) => row ?? undefined),
      );
      expect(notification).toMatchObject({
        params: { title: 'Silla ergonómica', count: 1, from: 'buyer' },
        link: `/account/sales/${orderId}#messages`,
      });
      const email = await waitFor(() =>
        ctx.mailer.sent.find(
          (mail) => mail.to === seller.email && mail.subject.startsWith('Tienes un mensaje'),
        ),
      );
      expect(email.text).toContain('¿Viene con factura?');
    },
  );

  it(
    'keeps the conversation between the two of them, once paid',
    {
      meta: {
        validates:
          'Solo el comprador y el vendedor ven y escriben en la conversación; otros reciben 404, sin sesión 401, sin e-mail verificado 403, y antes de pagar no se puede escribir.',
      },
    },
    async () => {
      const { buyer, packId } = await pack();
      const stranger = await signUp(ctx, { verified: true, name: 'Stranger' });
      expect((await read(stranger, packId)).json().code).toBe('pack_not_found');
      expect((await send(stranger, packId, 'Hola')).statusCode).toBe(404);
      expect((await send(null, packId, 'Hola')).statusCode).toBe(401);
      expect((await read(buyer, 'not-a-uuid')).statusCode).toBe(404);
      expect((await read(buyer, randomUUID())).statusCode).toBe(404);
      expect((await send(buyer, packId, '   ')).statusCode).toBe(422);

      const unverified = await signUp(ctx, { name: 'Unverified' });
      const res = await send(unverified, packId, 'Hola');
      expect(res.statusCode).toBe(403);

      const unpaid = await pack(false);
      const early = await send(unpaid.buyer, unpaid.packId, '¿Ya la tienes lista?');
      expect(early.statusCode).toBe(409);
      expect(early.json().code).toBe('pack_not_paid');
    },
  );
});
