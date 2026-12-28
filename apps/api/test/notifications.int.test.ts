import { randomUUID } from 'node:crypto';
import type { NotificationsDto, PurchaseDto, UnreadNotificationsDto } from '@mr/contracts';
import { firstValueFrom, take, timeout } from 'rxjs';
import { NotificationService } from '../src/modules/notifications/index.js';
import { NotificationStream } from '../src/modules/notifications/application/notification-stream.js';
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

const notificationsOf = async (user: TestUser, query = ''): Promise<NotificationsDto> => {
  const res = await ctx.http.inject({
    url: `/api/v1/notifications${query}`,
    headers: { cookie: user.cookie },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<NotificationsDto>();
};

/** Waits until the user has `count` notifications (they are written by event handlers). */
const waitForNotifications = (user: TestUser, count: number) =>
  waitFor(async () => {
    const page = await notificationsOf(user);
    return page.items.length >= count ? page : undefined;
  });

const post = (user: TestUser, url: string, payload: object = {}) =>
  ctx.http.inject({
    method: 'POST',
    url,
    headers: { cookie: user.cookie, 'idempotency-key': randomUUID() },
    payload,
  });

/** A paid one-unit sale of "Lámpara de escritorio" from a new seller to a new buyer. */
async function paidSale() {
  const seller = await signUp(ctx, { verified: true, name: 'Bell Seller' });
  const buyer = await signUp(ctx, { verified: true, name: 'Bell Buyer' });
  const listingId = await createListing(ctx, seller.id, {
    title: 'Lámpara de escritorio',
    priceMinor: 8_000_000n,
  });
  const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
  expect((await payPurchase(ctx, buyer, purchase.id, 'APRO')).statusCode).toBe(200);
  return { seller, buyer, orderId: purchase.packs[0]!.orders[0]!.id };
}

describe('notifications', () => {
  it(
    'tells the seller and the buyer about a paid sale',
    {
      meta: {
        validates:
          'Al pagarse una compra, el vendedor ve "¡Vendiste!" y el comprador ve su compra confirmada en la campana, cada uno con el enlace a su detalle.',
      },
    },
    async () => {
      const { seller, buyer, orderId } = await paidSale();

      const sellerPage = await waitForNotifications(seller, 1);
      expect(sellerPage.unread).toBe(1);
      expect(sellerPage.items[0]).toMatchObject({
        type: 'sale_new',
        params: { title: 'Lámpara de escritorio', quantity: 1 },
        link: `/account/sales/${orderId}`,
        readAt: null,
      });
      const buyerPage = await waitForNotifications(buyer, 1);
      expect(buyerPage.items[0]).toMatchObject({
        type: 'purchase_paid',
        params: { title: 'Lámpara de escritorio', count: 1 },
        link: `/account/purchases/${orderId}`,
      });
    },
  );

  it(
    'tells the seller when the buyer cancels, and the buyer when the money is back',
    {
      meta: {
        validates:
          'Si el comprador cancela, el vendedor recibe "no despaches" en la campana y el comprador el aviso de la devolución del dinero.',
      },
    },
    async () => {
      const { seller, buyer, orderId } = await paidSale();
      await waitForNotifications(seller, 1);
      const cancel = await post(buyer, `/api/v1/orders/${orderId}/cancel`, {
        reason: 'changed_mind',
      });
      expect(cancel.statusCode, cancel.body).toBe(200);

      const sellerPage = await waitForNotifications(seller, 2);
      expect(sellerPage.items[0]).toMatchObject({
        type: 'sale_cancelled',
        params: { by: 'buyer', quantity: 1 },
      });
      const buyerPage = await waitForNotifications(buyer, 2);
      expect(buyerPage.items[0]).toMatchObject({
        type: 'order_refunded',
        params: { amount: { currency: 'COP' } },
      });
      // The buyer cancelled it: no "they cancelled your purchase" for them.
      expect(buyerPage.items.map((n) => n.type)).not.toContain('purchase_cancelled');
    },
  );

  it(
    'marks notifications as read, only the user’s own',
    {
      meta: {
        validates:
          'Abrir una notificación la marca como leída y baja el contador; nadie puede marcar las de otra persona; "marcar todas" deja el contador en cero.',
      },
    },
    async () => {
      const { seller, buyer } = await paidSale();
      const [sale] = (await waitForNotifications(seller, 1)).items;
      const [purchase] = (await waitForNotifications(buyer, 1)).items;

      // The buyer cannot touch the seller's notification.
      const foreign = await post(buyer, '/api/v1/notifications/read', { ids: [sale!.id] });
      expect(foreign.json<UnreadNotificationsDto>().unread).toBe(1);
      expect((await notificationsOf(seller)).items[0]!.readAt).toBeNull();

      const own = await post(seller, '/api/v1/notifications/read', { ids: [sale!.id] });
      expect(own.json<UnreadNotificationsDto>()).toEqual({ unread: 0 });
      expect((await notificationsOf(seller)).items[0]!.readAt).not.toBeNull();

      expect(purchase!.readAt).toBeNull();
      const all = await post(buyer, '/api/v1/notifications/read-all');
      expect(all.json<UnreadNotificationsDto>()).toEqual({ unread: 0 });
      const unread = await ctx.http.inject({
        url: '/api/v1/notifications/unread',
        headers: { cookie: buyer.cookie },
      });
      expect(unread.json<UnreadNotificationsDto>()).toEqual({ unread: 0 });
    },
  );

  it(
    'writes one notification per event, pages newest first, and announces each change',
    {
      meta: {
        validates:
          'Un evento repetido no duplica la notificación; la lista va de la más nueva a la más vieja por páginas; y la campana abierta se entera al instante de cada notificación nueva.',
      },
    },
    async () => {
      const user = await signUp(ctx, { verified: true, name: 'Paged User' });
      const service = ctx.app.get(NotificationService);
      const stream = ctx.app.get(NotificationStream);
      const write = (eventId: string, listingTitle: string) =>
        ctx.prisma.$transaction((tx) =>
          service.record(tx, eventId, [
            {
              userId: user.id,
              type: 'question_asked',
              params: { listingTitle },
              link: '/account/questions',
            },
          ]),
        );

      const announced = firstValueFrom(stream.changesOf(user.id).pipe(take(1), timeout(5_000)));
      const eventId = randomUUID();
      await write(eventId, 'Primera');
      await announced;
      await write(eventId, 'Primera'); // the same event again
      await write(randomUUID(), 'Segunda');
      await write(randomUUID(), 'Tercera');

      const first = await notificationsOf(user, '?limit=2');
      expect(first.unread).toBe(3);
      expect(first.items.map((n) => n.params)).toEqual([
        { listingTitle: 'Tercera' },
        { listingTitle: 'Segunda' },
      ]);
      const second = await notificationsOf(user, `?limit=2&cursor=${first.nextCursor}`);
      expect(second.items.map((n) => n.params)).toEqual([{ listingTitle: 'Primera' }]);
      expect(second.nextCursor).toBeNull();
    },
  );

  it(
    'needs a session',
    { meta: { validates: 'Las notificaciones son privadas: sin sesión, la API responde 401.' } },
    async () => {
      for (const url of ['/api/v1/notifications', '/api/v1/notifications/stream']) {
        expect((await ctx.http.inject({ url })).statusCode).toBe(401);
      }
    },
  );
});
