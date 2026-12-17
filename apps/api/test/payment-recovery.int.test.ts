import type { PurchaseDto } from '@mr/contracts';
import { PurchaseExpiryService } from '../src/modules/ordering/index.js';
import {
  buyNow,
  createListing,
  payPurchase,
  signUp,
  startTestApp,
  TEST_ADDRESS,
  type TestContext,
  type TestUser,
} from './helpers.js';

let ctx: TestContext;
let seller: TestUser;
let buyer: TestUser;

beforeAll(async () => {
  ctx = await startTestApp();
  seller = await signUp(ctx, { verified: true, name: 'Recovery Seller' });
  buyer = await signUp(ctx, { verified: true, name: 'Recovery Buyer' });
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await ctx?.app.close();
});

type Psp = 'up' | 'answers lost' | 'down';

/** Controls what happens to the requests to the fake PSP. */
function pspMode(initial: Psp): (mode: Psp) => void {
  const realFetch = globalThis.fetch;
  let mode = initial;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (!String(input).includes('/v1/payments') || mode === 'up') return realFetch(input, init);
    if (mode === 'answers lost') await realFetch(input, init);
    throw new TypeError('fetch failed');
  });
  return (next) => {
    mode = next;
  };
}

/** The reservation is over: moves the purchase, not the shared simulated clock. */
const endReservation = (purchaseId: string) =>
  ctx.prisma.purchase.update({
    where: { id: purchaseId },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });

const statusOf = async (purchaseId: string) =>
  (await ctx.prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } })).status;

const stockOf = async (listingId: string) =>
  (await ctx.prisma.listing.findUniqueOrThrow({ where: { id: listingId } })).availableQuantity;

const sweep = () => ctx.app.get(PurchaseExpiryService).expireDue();

describe('a charge whose answer was lost', () => {
  it(
    'is found at the provider: the purchase is paid instead of expiring',
    {
      meta: {
        validates:
          'Si el cobro se hizo pero la respuesta se perdió, la compra queda pagada y con su envío, en lugar de vencerse con el dinero cobrado.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 2 });
      const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
      const psp = pspMode('answers lost');
      expect((await payPurchase(ctx, buyer, purchase.id, 'APRO')).statusCode).toBe(502);
      await endReservation(purchase.id);

      psp('down');
      await sweep();
      expect(await statusOf(purchase.id)).toBe('pending_payment'); // waits for the truth

      psp('up');
      await Promise.all([sweep(), sweep()]);
      await sweep();
      expect(await statusOf(purchase.id)).toBe('paid');
      expect(await stockOf(listingId)).toBe(1);
      const payments = await ctx.prisma.payment.findMany({ where: { purchaseId: purchase.id } });
      expect(payments).toMatchObject([{ status: 'approved', pspPaymentId: expect.any(String) }]);
      expect(await ctx.prisma.shipment.count({ where: { purchaseId: purchase.id } })).toBe(1);
    },
  );

  it(
    'expires the purchase once the provider confirms it never got the charge',
    {
      meta: {
        validates:
          'Si el medio de pago nunca recibió el cobro, la compra se puede reintentar hasta su hora límite; después vence y las unidades vuelven a la venta.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 2 });
      const purchase = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();
      const psp = pspMode('down');
      expect((await payPurchase(ctx, buyer, purchase.id, 'APRO')).statusCode).toBe(502);

      psp('up');
      await sweep();
      expect(await statusOf(purchase.id)).toBe('pending_payment'); // still time to retry

      await endReservation(purchase.id);
      await sweep();
      expect(await statusOf(purchase.id)).toBe('expired');
      expect(await stockOf(listingId)).toBe(2);
      const payment = await ctx.prisma.payment.findFirstOrThrow({
        where: { purchaseId: purchase.id },
      });
      expect(payment).toMatchObject({ status: 'rejected', statusDetail: 'not_received' });
    },
  );

  it(
    'is not charged again when the buyer starts the checkout over',
    {
      meta: {
        validates:
          'Si el comprador vuelve a empezar la compra porque no vio la respuesta del pago, se le avisa que ya pagó y no se le cobra otra vez.',
      },
    },
    async () => {
      const listingId = await createListing(ctx, seller.id, { stock: 5 });
      const placeFromCart = () =>
        ctx.http.inject({
          method: 'POST',
          url: '/api/v1/purchases',
          headers: { cookie: buyer.cookie },
          payload: { from: 'cart', newAddress: TEST_ADDRESS },
        });
      await ctx.http.inject({
        method: 'POST',
        url: '/api/v1/cart/items',
        headers: { cookie: buyer.cookie },
        payload: { listingId, quantity: 1 },
      });
      const fromCart = (await placeFromCart()).json<PurchaseDto>();
      const fromListing = (await buyNow(ctx, buyer, { listingId })).json<PurchaseDto>();

      const psp = pspMode('answers lost');
      for (const { id } of [fromCart, fromListing]) {
        expect((await payPurchase(ctx, buyer, id, 'APRO')).statusCode).toBe(502);
      }
      psp('up');

      for (const [again, purchase] of [
        [await placeFromCart(), fromCart],
        [await buyNow(ctx, buyer, { listingId }), fromListing],
      ] as const) {
        expect(again.statusCode, again.body).toBe(409);
        expect(again.json().code).toBe('order_already_paid');
        expect(await statusOf(purchase.id)).toBe('paid');
      }
      expect(await stockOf(listingId)).toBe(3);
    },
  );
});
