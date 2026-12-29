import { randomUUID } from 'node:crypto';
import type {
  BankAccountDto,
  OrderDto,
  PurchaseDto,
  WalletDto,
  WithdrawalDto,
} from '@mr/contracts';
import { ShipmentService } from '../src/modules/shipping/index.js';
import { MoneyReleaseService, WithdrawalService } from '../src/modules/wallet/index.js';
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
let buyer: TestUser;
const DAY = 86_400_000;

beforeAll(async () => {
  ctx = await startTestApp();
  buyer = await signUp(ctx, { verified: true, name: 'Release Buyer' });
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await ctx?.app.close();
});

async function walletOf(user: TestUser): Promise<WalletDto> {
  const res = await ctx.http.inject({ url: '/api/v1/wallet', headers: { cookie: user.cookie } });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<WalletDto>();
}

/** A sale of $ 50.000, already in the seller's ledger. */
async function bookedSale(seller: TestUser) {
  const listingId = await createListing(ctx, seller.id, { priceMinor: 5_000_000n });
  const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
  await payPurchase(ctx, buyer, purchase.id, 'APRO');
  const orderId = purchase.packs[0]!.orders[0]!.id;
  const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  await waitFor(async () =>
    (await ctx.prisma.ledgerTransaction.count({ where: { reference: orderId } })) === 1
      ? true
      : undefined,
  );
  return { orderId, net: 5_000_000n - order.saleFeeMinor };
}

const account = (number: string) => ({
  bank: 'Banco Cordillera',
  type: 'savings',
  number,
  holderName: 'Vendedora de Prueba',
  documentNumber: '1.020.304.050',
});

const saveAccount = (user: TestUser, number = '2401 1223 344') =>
  ctx.http.inject({
    method: 'PUT',
    url: '/api/v1/wallet/bank-account',
    headers: { cookie: user.cookie },
    payload: account(number),
  });

const withdraw = (user: TestUser, amount: string, key: string = randomUUID()) =>
  ctx.http.inject({
    method: 'POST',
    url: '/api/v1/wallet/withdrawals',
    headers: { cookie: user.cookie, 'idempotency-key': key },
    payload: { amount },
  });

/** A seller with `minor` already released, without going through a sale. */
async function sellerWith(minor: bigint): Promise<TestUser> {
  const seller = await signUp(ctx, { verified: true, name: 'Withdraw Seller' });
  const now = new Date();
  const entry = (account: string, amountMinor: bigint) => ({
    account,
    amountMinor,
    currency: 'COP',
    createdAt: now,
  });
  await ctx.prisma.ledgerTransaction.create({
    data: {
      type: 'release',
      reference: randomUUID(),
      description: 'Opening balance',
      currency: 'COP',
      createdAt: now,
      entries: {
        create: [
          entry(`seller:${seller.id}:pending`, minor),
          entry(`seller:${seller.id}:available`, -minor),
        ],
      },
    },
  });
  return seller;
}

describe('releasing the money of a sale', () => {
  it(
    'makes it available 3 days after the delivery',
    {
      meta: {
        validates:
          'Tres días después de entregar el paquete, el dinero de la venta pasa de "a liberar" a "disponible", y el vendedor recibe un e-mail y un aviso en la campana.',
      },
    },
    async () => {
      const seller = await signUp(ctx, { verified: true, name: 'Release Seller' });
      const { orderId, net } = await bookedSale(seller);
      const onShipment = (id: string, action: string) =>
        ctx.http.inject({
          method: 'POST',
          url: `/api/v1/shipments/${id}/${action}`,
          headers: { cookie: seller.cookie },
        });
      const order = await ctx.http.inject({
        url: `/api/v1/orders/${orderId}`,
        headers: { cookie: seller.cookie },
      });
      const shipmentId = order.json<OrderDto>().shipment!.id;
      await onShipment(shipmentId, 'label');
      expect((await onShipment(shipmentId, 'dispatch')).statusCode).toBe(200);
      expect((await walletOf(seller)).available.amount).toBe('0');

      // As if it had been dispatched two weeks ago: delivered, and more than 3 days have passed.
      const row = await ctx.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
      const before = (date: Date | null) => new Date(date!.getTime() - 14 * DAY);
      await ctx.prisma.shipment.update({
        where: { id: shipmentId },
        data: { dispatchedAt: before(row.dispatchedAt), nextEventAt: before(row.nextEventAt) },
      });
      await ctx.app.get(ShipmentService).movePackages();

      const wallet = await waitFor(async () => {
        const w = await walletOf(seller);
        return w.available.amount !== '0' ? w : undefined;
      });
      expect(wallet.available.amount).toBe(net.toString());
      expect(wallet.pending.amount).toBe('0');
      expect(wallet.movements[0]).toMatchObject({
        type: 'release',
        orderId,
        breakdown: null,
        net: { amount: net.toString() },
      });
      const { deliveredAt } = await ctx.prisma.shipment.findUniqueOrThrow({
        where: { id: shipmentId },
      });
      const release = await ctx.prisma.moneyRelease.findUniqueOrThrow({ where: { orderId } });
      expect(release.releaseAt.getTime() - deliveredAt!.getTime()).toBe(3 * DAY);

      // The seller hears it twice: an e-mail and the bell.
      const email = await waitFor(() =>
        ctx.mailer.sent.find(
          (mail) => mail.to === seller.email && mail.subject.startsWith('Ya puedes usar'),
        ),
      );
      expect(email.text).toContain('1 × ');
      const notification = await waitFor(() =>
        ctx.prisma.notification
          .findFirst({
            where: { userId: seller.id, type: 'money_released' },
          })
          .then((row) => row ?? undefined),
      );
      expect(notification).toMatchObject({
        link: '/account/wallet',
        params: { amount: { amount: net.toString(), currency: 'COP' } },
      });
    },
  );

  it(
    'announces the date before it is due, and releases once',
    {
      meta: {
        validates:
          'Antes de la fecha, el vendedor ve cuándo se libera cada venta y no puede retirarla; al cumplirse, se libera una sola vez.',
      },
    },
    async () => {
      const seller = await signUp(ctx, { verified: true, name: 'Upcoming Seller' });
      const { orderId, net } = await bookedSale(seller);
      const releaseAt = new Date(Date.now() + 2 * DAY);
      await ctx.prisma.moneyRelease.create({ data: { orderId, sellerId: seller.id, releaseAt } });
      const releases = ctx.app.get(MoneyReleaseService);
      await releases.releaseDue();
      const waiting = await walletOf(seller);
      expect(waiting.available.amount).toBe('0');
      expect(waiting.releaseDays).toBe(3);
      expect(waiting.upcoming).toMatchObject([
        { orderId, amount: { amount: net.toString() }, releaseAt: releaseAt.toISOString() },
      ]);

      await ctx.prisma.moneyRelease.update({
        where: { orderId },
        data: { releaseAt: new Date(Date.now() - DAY) },
      });
      await Promise.all([releases.releaseDue(), releases.releaseDue()]);
      const released = await walletOf(seller);
      expect(released.available.amount).toBe(net.toString());
      expect(released.upcoming).toEqual([]);
    },
  );
});

describe('withdrawing', () => {
  it(
    'sends the money to the saved account, once per request',
    {
      meta: {
        validates:
          'El vendedor retira dinero disponible a su cuenta bancaria, recibe un e-mail y, si repite la solicitud, el dinero sale una sola vez. Nadie ve el número completo de la cuenta.',
      },
    },
    async () => {
      const seller = await sellerWith(10_000_000n);
      const noAccount = await withdraw(seller, '100');
      expect(noAccount.json()).toMatchObject({ status: 409, code: 'bank_account_required' });

      const saved = await saveAccount(seller);
      expect(saved.statusCode, saved.body).toBe(200);
      expect(saved.json<BankAccountDto>()).toMatchObject({ lastFour: '3344' });
      expect(saved.body).not.toContain('24011223344');

      const key = randomUUID();
      const [a, b] = await Promise.all([
        withdraw(seller, '4000000', key),
        withdraw(seller, '4000000', key),
      ]);
      expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
      expect(a.json<WithdrawalDto>().id).toBe(b.json<WithdrawalDto>().id);
      const other = await withdraw(seller, '1', key);
      expect(other.json()).toMatchObject({ code: 'idempotency_key_reused' });

      const wallet = await walletOf(seller);
      expect(wallet.available.amount).toBe('6000000');
      expect(wallet.withdrawals).toMatchObject([{ status: 'paid', lastFour: '3344' }]);
      expect(wallet.movements[0]).toMatchObject({
        type: 'withdrawal',
        orderId: null,
        net: { amount: '-4000000' },
      });
      expect(JSON.stringify(wallet)).not.toContain('24011223344');
      await waitFor(() =>
        ctx.mailer.sent.find(
          (m) => m.to === seller.email && m.subject.startsWith('Tu retiro de $'),
        ),
      );
    },
  );

  it(
    'never lets out more than what is available, even at the same time',
    {
      meta: {
        validates:
          'No se puede retirar más de lo disponible, ni siquiera con dos retiros al mismo tiempo.',
      },
    },
    async () => {
      const seller = await sellerWith(10_000_000n);
      await saveAccount(seller);
      expect((await withdraw(seller, '10000001')).json().code).toBe('insufficient_funds');
      const both = await Promise.all([withdraw(seller, '7000000'), withdraw(seller, '7000000')]);
      expect(both.map((res) => res.statusCode).sort()).toEqual([201, 409]);
      expect((await walletOf(seller)).available.amount).toBe('3000000');
    },
  );

  it(
    'gives the money back when the bank refuses it',
    {
      meta: {
        validates:
          'Si el banco rechaza el retiro, el dinero vuelve al saldo disponible y el vendedor se entera.',
      },
    },
    async () => {
      const seller = await sellerWith(10_000_000n);
      await saveAccount(seller, '24011220000');
      const res = await withdraw(seller, '10000000');
      expect(res.json<WithdrawalDto>().status).toBe('rejected');
      const wallet = await walletOf(seller);
      expect(wallet.available.amount).toBe('10000000');
      expect(new Set(wallet.movements.map((m) => m.type))).toEqual(
        new Set(['release', 'withdrawal', 'withdrawal_returned']),
      );
      await waitFor(() =>
        ctx.mailer.sent.find(
          (m) => m.to === seller.email && m.subject.startsWith('No pudimos enviar tu retiro'),
        ),
      );
    },
  );

  it(
    'waits for a provider that is down and then pays once',
    {
      meta: {
        validates:
          'Si el medio de pago no responde, el retiro queda en proceso, el dinero queda apartado y se envía una sola vez cuando vuelve.',
      },
    },
    async () => {
      const seller = await sellerWith(10_000_000n);
      await saveAccount(seller);
      const realFetch = globalThis.fetch;
      let down = true;
      let sent = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (!String(input).endsWith('/payouts')) return realFetch(input, init);
        if (down) throw new TypeError('fetch failed');
        const response = await realFetch(input, init);
        if (response.status === 201) sent++;
        return response;
      });
      const res = await withdraw(seller, '10000000');
      expect(res.json<WithdrawalDto>().status).toBe('processing');
      expect((await walletOf(seller)).available.amount).toBe('0');

      down = false;
      const withdrawals = ctx.app.get(WithdrawalService);
      await Promise.all([withdrawals.finishPending(), withdrawals.finishPending()]);
      const wallet = await walletOf(seller);
      expect(wallet.withdrawals[0]?.status).toBe('paid');
      expect(wallet.available.amount).toBe('0');
      expect(sent).toBe(1);
    },
  );

  it(
    'asks for a confirmed e-mail, a key and valid data',
    {
      meta: {
        validates:
          'Para retirar hay que tener sesión y el e-mail confirmado, y la cuenta y el valor deben ser válidos.',
      },
    },
    async () => {
      const unverified = await signUp(ctx, { name: 'Unverified Seller' });
      expect((await saveAccount(unverified)).json().code).toBe('email_not_verified');
      expect((await withdraw(unverified, '100')).json().code).toBe('email_not_verified');

      const seller = await sellerWith(10_000_000n);
      expect((await saveAccount(seller, '123')).statusCode).toBe(422);
      await saveAccount(seller);
      for (const amount of ['0', '-5', '1.5']) {
        expect((await withdraw(seller, amount)).statusCode).toBe(422);
      }
      const noKey = await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/wallet/withdrawals',
        headers: { cookie: seller.cookie },
        payload: { amount: '100' },
      });
      expect(noKey.json().code).toBe('idempotency_key_required');
      const guest = await ctx.http.inject({ url: '/api/v1/wallet' });
      expect(guest.statusCode).toBe(401);
    },
  );
});
