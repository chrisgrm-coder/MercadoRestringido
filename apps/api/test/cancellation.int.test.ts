import { randomUUID } from 'node:crypto';
import type { CancelReason, OrderDto, OrderFilter, OrderListDto, PurchaseDto } from '@mr/contracts';
import { OrderCancellationService } from '../src/modules/ordering/index.js';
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
let seller: TestUser;
let buyer: TestUser;

beforeAll(async () => {
  ctx = await startTestApp();
  seller = await signUp(ctx, { verified: true, name: 'Cancel Seller' });
  buyer = await signUp(ctx, { verified: true, name: 'Cancel Buyer' });
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await ctx?.app.close();
});

const cancel = (user: TestUser, orderId: string, reason: CancelReason) =>
  ctx.http.inject({
    method: 'POST',
    url: `/api/v1/orders/${orderId}/cancel`,
    headers: { cookie: user.cookie, 'idempotency-key': randomUUID() },
    payload: { reason },
  });

const onShipment = (action: 'label' | 'dispatch', shipmentId: string) =>
  ctx.http.inject({
    method: 'POST',
    url: `/api/v1/shipments/${shipmentId}/${action}`,
    headers: { cookie: seller.cookie },
  });

async function orderOf(user: TestUser, orderId: string): Promise<OrderDto> {
  const res = await ctx.http.inject({
    method: 'GET',
    url: `/api/v1/orders/${orderId}`,
    headers: { cookie: user.cookie },
  });
  return res.json<OrderDto>();
}

/** A paid "Buy now" of one unit, with its package. */
async function paidOrder(from: TestUser = buyer) {
  const listingId = await createListing(ctx, seller.id, { stock: 3 });
  const purchase = (await buyNow(ctx, from, { listingId })).json<PurchaseDto>();
  const paid = await payPurchase(ctx, from, purchase.id, 'APRO');
  expect(paid.json(), paid.body).toMatchObject({ purchaseStatus: 'paid' });
  const orderId = purchase.packs[0]!.orders[0]!.id;
  const shipmentId = (await orderOf(seller, orderId)).shipment!.id;
  return { listingId, purchaseId: purchase.id, orderId, shipmentId };
}

const stockOf = async (listingId: string) =>
  (await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } })).availableQuantity;

/** Makes the PSP unreachable for refunds until the returned function is called. */
function refundsDown(): () => void {
  const realFetch = globalThis.fetch;
  let down = true;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (down && String(input).endsWith('/refunds')) throw new TypeError('fetch failed');
    return realFetch(input, init);
  });
  return () => {
    down = false;
  };
}

describe('cancelling a paid order', () => {
  it(
    'lets the buyer cancel before it ships, gives the money back and warns the seller',
    {
      meta: {
        validates:
          'El comprador puede cancelar antes del despacho: recupera su dinero, las unidades vuelven a la venta y el vendedor recibe el aviso de no despachar.',
      },
    },
    async () => {
      const { listingId, orderId, shipmentId } = await paidOrder();
      expect(await stockOf(listingId)).toBe(2);

      const res = await cancel(buyer, orderId, 'changed_mind');
      expect(res.statusCode, res.body).toBe(200);
      const order = res.json<OrderDto>();
      expect(order).toMatchObject({
        status: 'refunded',
        shipment: null,
        cancellation: { by: 'buyer', reason: 'changed_mind' },
      });
      expect(order.history.map((entry) => entry.status)).toEqual([
        'pending_payment',
        'paid',
        'pending_cancel',
        'refunded',
      ]);
      expect((await orderOf(seller, orderId)).cancellation?.reason).toBe('changed_mind');
      expect(await stockOf(listingId)).toBe(3);

      await onShipment('label', shipmentId);
      expect((await onShipment('dispatch', shipmentId)).json().code).toBe('shipment_cancelled');

      const toSeller = await waitFor(() =>
        ctx.mailer.sent.find(
          (m) => m.to === seller.email && m.subject.startsWith('No despaches: cancelaron'),
        ),
      );
      expect(toSeller.text).toContain(orderId);
      const toBuyer = await waitFor(() =>
        ctx.mailer.sent.find(
          (m) => m.to === buyer.email && m.subject.startsWith('Te devolvimos el dinero'),
        ),
      );
      expect(toBuyer.text).toContain('Cancelamos tu compra');
    },
  );

  it(
    'asks each side for one of its own reasons, and hides the order from others',
    {
      meta: {
        validates:
          'Para cancelar hay que dar un motivo propio de quien cancela, y nadie ajeno al pedido puede cancelarlo.',
      },
    },
    async () => {
      const { orderId } = await paidOrder();
      const stranger = await signUp(ctx, { verified: true });
      expect((await cancel(stranger, orderId, 'changed_mind')).json().code).toBe('order_not_found');
      for (const [user, reason] of [
        [buyer, 'no_stock'],
        [seller, 'changed_mind'],
      ] as const) {
        const res = await cancel(user, orderId, reason);
        expect(res.statusCode).toBe(422);
        expect(res.json().code).toBe('invalid_cancel_reason');
      }
      expect((await cancel(buyer, orderId, 'nonsense' as CancelReason)).statusCode).toBe(422);
      expect((await orderOf(buyer, orderId)).status).toBe('paid');
    },
  );

  it(
    'keeps the cancellation when the payment provider is down, and refunds once it is back',
    {
      meta: {
        validates:
          'Si el medio de pago no responde al cancelar, la cancelación queda en firme, el paquete ya no se puede despachar y el dinero se devuelve solo, una única vez.',
      },
    },
    async () => {
      const { listingId, orderId, purchaseId, shipmentId } = await paidOrder();
      await onShipment('label', shipmentId);
      const pspIsBack = refundsDown();

      const res = await cancel(seller, orderId, 'no_stock');
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json<OrderDto>()).toMatchObject({ status: 'pending_cancel', refundedAt: null });
      expect((await onShipment('dispatch', shipmentId)).json().code).toBe('shipment_cancelled');
      expect((await cancel(buyer, orderId, 'changed_mind')).json<OrderDto>()).toMatchObject({
        status: 'pending_cancel',
        cancellation: { by: 'seller' }, // the first one to cancel
      });

      pspIsBack();
      const sweep = ctx.app.get(OrderCancellationService);
      await Promise.all([sweep.finishPending(), sweep.finishPending()]);
      expect(await orderOf(buyer, orderId)).toMatchObject({ status: 'refunded' });
      const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { purchaseId } });
      expect(payment.refundedMinor).toBe(payment.amountMinor);
      expect(await stockOf(listingId)).toBe(3);
      const refunds = await ctx.prisma.orderStatusHistory.count({
        where: { orderId, status: 'refunded' },
      });
      expect(refunds).toBe(1);
    },
  );

  it(
    'never both ships and refunds an order, whoever is faster',
    {
      meta: {
        validates:
          'Si se cancela y se despacha al mismo tiempo, solo ocurre una de las dos: nunca se devuelve el dinero de un paquete que salió.',
      },
    },
    async () => {
      for (let round = 0; round < 6; round++) {
        const { orderId, shipmentId } = await paidOrder();
        await onShipment('label', shipmentId);
        const [cancelled, dispatched] = await Promise.all([
          cancel(buyer, orderId, 'changed_mind'),
          onShipment('dispatch', shipmentId),
        ]);
        expect([cancelled.statusCode, dispatched.statusCode].sort()).toEqual([200, 409]);
        const order = await orderOf(buyer, orderId);
        if (dispatched.statusCode === 200) {
          expect(cancelled.json().code).toBe('order_already_shipped');
          expect(order).toMatchObject({ status: 'paid', shipment: { status: 'shipped' } });
        } else {
          expect(dispatched.json().code).toBe('shipment_cancelled');
          expect(order).toMatchObject({ status: 'refunded', shipment: null });
        }
      }
    },
  );
});

describe('sales nobody dispatches', () => {
  it(
    'are cancelled long after their deadline, with the money back',
    {
      meta: {
        validates:
          'Si el vendedor no despacha, la venta se cancela sola días después del plazo y el comprador recupera su dinero; las apenas atrasadas y las ya despachadas siguen.',
      },
    },
    async () => {
      const DAY = 86_400_000;
      // Their own buyer: each purchase saves an address, and an account holds ten.
      const customer = await signUp(ctx, { verified: true, name: 'Patient Buyer' });
      const forgotten = await paidOrder(customer);
      const late = await paidOrder(customer);
      const shipped = await paidOrder(customer);
      await onShipment('label', shipped.shipmentId);
      await onShipment('dispatch', shipped.shipmentId);
      const overdueBy = (shipmentId: string, days: number) =>
        ctx.prisma.shipment.update({
          where: { id: shipmentId },
          data: { handlingDeadline: new Date(Date.now() - days * DAY) },
        });
      await overdueBy(forgotten.shipmentId, 20);
      await overdueBy(shipped.shipmentId, 20);
      await overdueBy(late.shipmentId, 1);

      const cancellations = ctx.app.get(OrderCancellationService);
      await Promise.all([cancellations.cancelNotDispatched(), cancellations.cancelNotDispatched()]);

      const order = await waitFor(async () => {
        const o = await orderOf(customer, forgotten.orderId);
        return o.status === 'refunded' ? o : undefined;
      });
      expect(order.cancellation).toMatchObject({ by: 'system', reason: 'not_dispatched' });
      expect(await stockOf(forgotten.listingId)).toBe(3);
      expect(await ctx.prisma.refund.count({ where: { orderId: forgotten.orderId } })).toBe(1);
      expect((await orderOf(customer, late.orderId)).status).toBe('paid');
      expect((await orderOf(customer, shipped.orderId)).status).toBe('paid');

      const about = (user: TestUser, text: string) =>
        waitFor(() =>
          ctx.mailer.sent.find(
            (m) =>
              m.to === user.email && m.text?.includes(forgotten.orderId) && m.text.includes(text),
          ),
        );
      await about(seller, 'No envíes el paquete');
      await about(customer, 'a tiempo, así que cancelamos la compra');
    },
  );
});

describe('order lists by status', () => {
  it(
    'filters purchases and sales by where they are',
    {
      meta: {
        validates:
          '"Mis compras" y "Mis ventas" se pueden filtrar por en preparación, en camino, entregadas y canceladas, sin mezclar pedidos.',
      },
    },
    async () => {
      const someone = await signUp(ctx, { verified: true });
      const preparing = await paidOrder(someone);
      const shipped = await paidOrder(someone);
      const delivered = await paidOrder(someone);
      const cancelled = await paidOrder(someone);
      const unpaid = (
        await buyNow(ctx, someone, { listingId: preparing.listingId })
      ).json<PurchaseDto>();
      for (const { shipmentId } of [shipped, delivered]) {
        await onShipment('label', shipmentId);
        await onShipment('dispatch', shipmentId);
      }
      await ctx.prisma.shipment.update({
        where: { id: delivered.shipmentId },
        data: { status: 'delivered', step: 'delivered', nextEventAt: null },
      });
      await cancel(someone, cancelled.orderId, 'wrong_item');

      const ids = async (user: TestUser, role: string, status?: OrderFilter) => {
        const query = status ? `&status=${status}` : '';
        const res = await ctx.http.inject({
          method: 'GET',
          url: `/api/v1/orders?role=${role}${query}`,
          headers: { cookie: user.cookie },
        });
        return res.json<OrderListDto>().items.map((order) => order.id);
      };
      expect(await ids(someone, 'buyer', 'preparing')).toEqual([preparing.orderId]);
      expect(await ids(someone, 'buyer', 'shipped')).toEqual([shipped.orderId]);
      expect(await ids(someone, 'buyer', 'delivered')).toEqual([delivered.orderId]);
      expect(await ids(someone, 'buyer', 'cancelled')).toEqual([cancelled.orderId]);
      const all = await ids(someone, 'buyer');
      expect(all).toHaveLength(5);
      expect(all).toContain(unpaid.packs[0]!.orders[0]!.id);

      expect(await ids(seller, 'seller', 'delivered')).toEqual([delivered.orderId]);
      expect(await ids(someone, 'seller', 'delivered')).toEqual([]);
    },
  );
});
