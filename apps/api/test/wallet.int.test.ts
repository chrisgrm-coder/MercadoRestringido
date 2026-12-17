import { randomUUID } from 'node:crypto';
import type { OrderDto, PurchaseDto, WalletDto } from '@mr/contracts';
import { TEST_FAKE_PSP_PORT } from './global-setup.js';
import {
  buyNow,
  createListing,
  payPurchase,
  signUp,
  startTestApp,
  TEST_ADDRESS,
  type TestContext,
  type TestUser,
  waitFor,
} from './helpers.js';

let ctx: TestContext;

const PSP = `http://127.0.0.1:${TEST_FAKE_PSP_PORT}`;

beforeAll(async () => {
  ctx = await startTestApp();
});

afterAll(async () => {
  await ctx?.app.close();
});

async function walletOf(user: TestUser): Promise<WalletDto> {
  const res = await ctx.http.inject({
    method: 'GET',
    url: '/api/v1/wallet',
    headers: { cookie: user.cookie },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<WalletDto>();
}

function refund(user: TestUser, orderId: string) {
  return ctx.http.inject({
    method: 'POST',
    url: `/api/v1/orders/${orderId}/cancel`,
    headers: { cookie: user.cookie, 'idempotency-key': randomUUID() },
    payload: { reason: 'no_stock' },
  });
}

/** A seller with one sale of `quantity` units, paid with APRO. */
async function paidSale(options: { stock?: number; quantity?: number } = {}) {
  const seller = await signUp(ctx, { verified: true, name: 'Wallet Seller' });
  const buyer = await signUp(ctx, { verified: true, name: 'Wallet Buyer' });
  const listingId = await createListing(ctx, seller.id, {
    priceMinor: 10_000_000n, // $ 100.000
    stock: options.stock ?? 5,
  });
  const placed = await buyNow(ctx, buyer, { listingId, quantity: options.quantity ?? 1 });
  expect(placed.statusCode, placed.body).toBe(201);
  const purchase = placed.json<PurchaseDto>();
  const paid = await payPurchase(ctx, buyer, purchase.id, 'APRO');
  expect(paid.json()).toMatchObject({ purchaseStatus: 'paid' });
  const orderId = purchase.packs[0]!.orders[0]!.id;
  const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return { seller, buyer, listingId, purchase, orderId, order };
}

const ledgerSum = async () =>
  (await ctx.prisma.ledgerEntry.aggregate({ _sum: { amountMinor: true } }))._sum.amountMinor ?? 0n;

describe('the seller wallet', () => {
  it(
    'books a paid sale: the seller earns the items minus the fee, pending release',
    {
      meta: {
        validates:
          'Al venderse un producto, el vendedor ve en su billetera lo que ganará menos la comisión, pendiente de liberar; el comprador no ve la comisión.',
      },
    },
    async () => {
      const { seller, buyer, orderId, order } = await paidSale({ quantity: 2 });
      expect(order.saleFeeMinor).toBeGreaterThan(0n);
      // $ 200.000 ship for free: the seller pays the $ 9.900 of the local zone.
      expect(order.sellerShippingMinor).toBe(990_000n);
      const net = 20_000_000n - order.saleFeeMinor - 990_000n;

      const wallet = await waitFor(async () => {
        const w = await walletOf(seller);
        return w.movements.length > 0 ? w : undefined;
      });
      expect(wallet.pending).toEqual({ amount: net.toString(), currency: 'COP' });
      expect(wallet.available).toEqual({ amount: '0', currency: 'COP' });
      expect(wallet.movements[0]).toMatchObject({
        type: 'sale',
        orderId,
        breakdown: {
          gross: { amount: '20000000' },
          fee: { amount: (-order.saleFeeMinor).toString() },
          shipping: { amount: '-990000' },
        },
        net: { amount: net.toString() },
      });

      // The seller sees the fee and the shipping on the sale; the buyer does not.
      const asSeller = await ctx.http.inject({
        url: `/api/v1/orders/${orderId}`,
        headers: { cookie: seller.cookie },
      });
      expect(asSeller.json<OrderDto>().saleFee).toEqual({
        amount: order.saleFeeMinor.toString(),
        currency: 'COP',
      });
      const asBuyer = await ctx.http.inject({
        url: `/api/v1/orders/${orderId}`,
        headers: { cookie: buyer.cookie },
      });
      expect(asBuyer.json<OrderDto>().saleFee).toBeNull();
      expect(asSeller.json<OrderDto>().sellerShipping?.amount).toBe('990000');
      expect(asBuyer.json<OrderDto>().sellerShipping).toBeNull();

      // Double entry: everything ever booked adds up to zero.
      expect(await ledgerSum()).toBe(0n);
      expect((await walletOf(buyer)).movements).toEqual([]);
    },
  );
});

describe('refunding a sale', () => {
  it(
    'gives the buyer everything back, restocks, and reverses the ledger, once',
    {
      meta: {
        validates:
          'Al reembolsar, el comprador recibe todo su dinero, el stock vuelve y la venta se anula en la billetera, una sola vez.',
      },
    },
    async () => {
      const { seller, buyer, listingId, orderId, order, purchase } = await paidSale({ stock: 3 });
      await waitFor(async () => ((await walletOf(seller)).movements.length > 0 ? true : undefined));

      const res = await refund(seller, orderId);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json<OrderDto>()).toMatchObject({ status: 'refunded' });
      expect(res.json<OrderDto>().refundedAt).not.toBeNull();

      const listing = await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } });
      expect(listing.availableQuantity).toBe(3);
      expect(listing.soldQuantity).toBe(0);

      const payment = await ctx.prisma.payment.findFirstOrThrow({
        where: { purchaseId: purchase.id },
      });
      expect(payment).toMatchObject({ status: 'refunded', refundedMinor: order.totalMinor });
      const atPsp = await (await fetch(`${PSP}/v1/payments/${payment.pspPaymentId}`)).json();
      expect(atPsp).toMatchObject({ status: 'refunded', amountRefunded: String(order.totalMinor) });

      const wallet = await waitFor(async () => {
        const w = await walletOf(seller);
        return w.movements.length === 2 ? w : undefined;
      });
      expect(wallet.pending.amount).toBe('0');
      expect(wallet.movements[0]).toMatchObject({
        type: 'refund',
        breakdown: {
          gross: { amount: '-10000000' },
          fee: { amount: order.saleFeeMinor.toString() },
          shipping: { amount: '990000' },
        },
      });
      expect(await ledgerSum()).toBe(0n);

      await waitFor(() =>
        ctx.mailer.sent.find(
          (m) => m.to === buyer.email && m.subject.startsWith('Te devolvimos el dinero'),
        ),
      );

      // Again: same answer, nothing refunded or booked twice.
      const again = await refund(seller, orderId);
      expect(again.statusCode).toBe(200);
      expect(await ctx.prisma.refund.count({ where: { orderId } })).toBe(1);
      expect(await ctx.prisma.ledgerTransaction.count({ where: { reference: orderId } })).toBe(2);
    },
  );

  it(
    'handles two clicks at once as a single refund',
    {
      meta: {
        validates:
          'Si el vendedor hace doble clic en reembolsar, el dinero se devuelve una sola vez.',
      },
    },
    async () => {
      const { seller, orderId, purchase, order } = await paidSale();
      const [a, b] = await Promise.all([refund(seller, orderId), refund(seller, orderId)]);
      expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
      const payment = await ctx.prisma.payment.findFirstOrThrow({
        where: { purchaseId: purchase.id },
      });
      expect(payment.refundedMinor).toBe(order.totalMinor);
      await waitFor(async () =>
        (await ctx.prisma.ledgerTransaction.count({ where: { reference: orderId } })) === 2
          ? true
          : undefined,
      );
    },
  );

  it(
    'refunds one order of a multi-seller purchase without touching the other',
    {
      meta: {
        validates:
          'En una compra a varios vendedores, cada uno reembolsa solo su parte sin afectar a los demás.',
      },
    },
    async () => {
      const sellerA = await signUp(ctx, { verified: true, name: 'Split Seller A' });
      const sellerB = await signUp(ctx, { verified: true, name: 'Split Seller B' });
      const buyer = await signUp(ctx, { verified: true, name: 'Split Buyer' });
      for (const seller of [sellerA, sellerB]) {
        const listingId = await createListing(ctx, seller.id, { priceMinor: 5_000_000n });
        await ctx.http.inject({
          method: 'POST',
          url: '/api/v1/cart/items',
          headers: { cookie: buyer.cookie },
          payload: { listingId, quantity: 1 },
        });
      }
      const placed = await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/purchases',
        headers: { cookie: buyer.cookie },
        payload: { from: 'cart', newAddress: TEST_ADDRESS },
      });
      const purchase = placed.json<PurchaseDto>();
      await payPurchase(ctx, buyer, purchase.id, 'APRO');
      const orderOf = (sellerId: string) =>
        purchase.packs.find((p) => p.seller.id === sellerId)!.orders[0]!;

      expect((await refund(sellerA, orderOf(sellerA.id).id)).statusCode).toBe(200);
      const payment = await ctx.prisma.payment.findFirstOrThrow({
        where: { purchaseId: purchase.id },
      });
      expect(payment.status).toBe('approved');
      expect(payment.refundedMinor).toBe(BigInt(orderOf(sellerA.id).total.amount));

      // Another seller of the same purchase cannot cancel it.
      expect((await refund(sellerA, orderOf(sellerB.id).id)).statusCode).toBe(404);

      expect((await refund(sellerB, orderOf(sellerB.id).id)).statusCode).toBe(200);
      const after = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      expect(after).toMatchObject({ status: 'refunded', refundedMinor: after.amountMinor });
    },
  );

  it(
    'refuses orders that were not paid',
    { meta: { validates: 'No se puede reembolsar un pedido que nunca se pagó.' } },
    async () => {
      const seller = await signUp(ctx, { verified: true, name: 'Unpaid Seller' });
      const buyer = await signUp(ctx, { verified: true, name: 'Unpaid Buyer' });
      const listingId = await createListing(ctx, seller.id);
      const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
      const res = await refund(seller, purchase.packs[0]!.orders[0]!.id);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'order_not_cancellable' });
    },
  );
});

describe('the ledger, in the database', () => {
  it(
    'rejects an unbalanced transaction and any change to past entries',
    {
      meta: {
        validates:
          'Los registros contables deben cuadrar y, una vez guardados, no se pueden modificar ni borrar.',
      },
    },
    async () => {
      await expect(
        ctx.prisma.ledgerTransaction.create({
          data: {
            type: 'sale',
            reference: randomUUID(),
            description: 'broken',
            currency: 'COP',
            createdAt: new Date(),
            entries: {
              create: [
                {
                  account: 'psp_clearing',
                  amountMinor: 100n,
                  currency: 'COP',
                  createdAt: new Date(),
                },
              ],
            },
          },
        }),
      ).rejects.toThrow(/not balanced/);

      const { seller } = await paidSale();
      await waitFor(async () => ((await walletOf(seller)).movements.length > 0 ? true : undefined));
      const entry = await ctx.prisma.ledgerEntry.findFirstOrThrow({
        where: { account: `seller:${seller.id}:pending` },
      });
      await expect(
        ctx.prisma.ledgerEntry.update({ where: { id: entry.id }, data: { amountMinor: 0n } }),
      ).rejects.toThrow(/append-only/);
      await expect(ctx.prisma.ledgerEntry.delete({ where: { id: entry.id } })).rejects.toThrow(
        /append-only/,
      );
    },
  );
});
