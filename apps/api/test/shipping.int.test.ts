import { randomUUID } from 'node:crypto';
import type { CartDto, CheckoutQuoteDto, OrderDto, PurchaseDto, ShipmentDto } from '@mr/contracts';
import { ShipmentService } from '../src/modules/shipping/index.js';
import { OutboxRelay } from '../src/shared/events/outbox-relay.service.js';
import {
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
/** Ships from Bogotá (no address saved). */
let sellerA: TestUser;
/** Ships from Medellín. */
let sellerB: TestUser;

const DAY = 24 * 60 * 60_000;

beforeAll(async () => {
  ctx = await startTestApp();
  sellerA = await signUp(ctx, { verified: true, name: 'Shipping Seller A' });
  sellerB = await signUp(ctx, { verified: true, name: 'Shipping Seller B' });
  await saveAddress(sellerB, 'Medellín', 'Antioquia');
});

afterAll(async () => {
  await ctx?.app.close();
});

function saveAddress(user: TestUser, city: string, state: string) {
  return ctx.prisma.address.create({
    data: { ...TEST_ADDRESS, city, state, userId: user.id, isDefaultShipping: true },
  });
}

async function call<T>(user: TestUser, method: 'GET' | 'POST', path: string, payload?: object) {
  const res = await ctx.http.inject({
    method,
    url: `/api/v1${path}`,
    headers: { cookie: user.cookie, 'idempotency-key': randomUUID() },
    ...(payload ? { payload } : {}),
  });
  return { status: res.statusCode, body: res.json<T & { code?: string }>(), raw: res };
}

const label = (user: TestUser, id: string) =>
  ctx.http.inject({
    method: 'POST',
    url: `/api/v1/shipments/${id}/label`,
    headers: { cookie: user.cookie },
  });

/** Puts the listings in the cart of a buyer, checks it out to `state` and pays. */
async function buy(buyer: TestUser, listingIds: string[], state = TEST_ADDRESS.state) {
  for (const listingId of listingIds) {
    expect((await call(buyer, 'POST', '/cart/items', { listingId })).status).toBe(201);
  }
  const placed = await call<PurchaseDto>(buyer, 'POST', '/purchases', {
    from: 'cart',
    newAddress: { ...TEST_ADDRESS, state },
  });
  expect(placed.status, placed.raw.body).toBe(201);
  const paid = await payPurchase(ctx, buyer, placed.body.id, 'APRO');
  expect(paid.json().purchaseStatus).toBe('paid');
  return placed.body;
}

const orderOf = async (user: TestUser, id: string) =>
  (await call<OrderDto>(user, 'GET', `/orders/${id}`)).body;

/**
 * Makes a dispatched package older instead of moving the shared simulated clock, which would
 * reach the next test files. Its recorded steps move with it.
 */
async function dispatchedDaysAgo(shipmentId: string, days: number) {
  const row = await ctx.prisma.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
  const dispatchedAt = new Date(row.dispatchedAt!.getTime() - days * DAY);
  await ctx.prisma.shipment.update({
    where: { id: shipmentId },
    data: { dispatchedAt, nextEventAt: new Date(row.nextEventAt!.getTime() - days * DAY) },
  });
  await ctx.prisma.shipmentEvent.updateMany({
    where: { shipmentId, step: 'picked_up' },
    data: { at: dispatchedAt },
  });
}

describe('shipping costs', () => {
  it(
    'quotes to the capital until the buyer has an address, then to their department',
    {
      meta: {
        validates:
          'Antes de saber la dirección, el envío se estima a Bogotá; con una dirección guardada, se calcula a su departamento.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const listingId = await createListing(ctx, sellerB.id, { priceMinor: 5_000_000n });
      const quote = () =>
        call<CheckoutQuoteDto>(buyer, 'GET', `/checkout/quote?listingId=${listingId}`);

      const estimated = (await quote()).body;
      expect(estimated.shippingTo).toEqual({ state: 'Bogotá D.C.', estimated: true });
      expect(estimated.shipping.amount).toBe('1690000');

      await saveAddress(buyer, 'Manizales', 'Caldas');
      const known = (await quote()).body;
      expect(known.shippingTo).toEqual({ state: 'Caldas', estimated: false });
      expect(known.shipping.amount).toBe('1290000');
      expect(Date.parse(known.estimatedDelivery)).toBeLessThan(
        Date.parse(estimated.estimatedDelivery),
      );
    },
  );

  it(
    'charges each package by its own zone, to the address chosen at checkout',
    {
      meta: {
        validates:
          'Cada paquete paga el envío según la ciudad de su vendedor y la dirección elegida al comprar, no la estimada en el carrito.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const fromBogota = await createListing(ctx, sellerA.id, { priceMinor: 2_000_000n });
      const fromMedellin = await createListing(ctx, sellerB.id, { priceMinor: 3_000_000n });
      for (const listingId of [fromBogota, fromMedellin]) {
        await call(buyer, 'POST', '/cart/items', { listingId });
      }
      const cart = (await call<CartDto>(buyer, 'GET', '/cart')).body;
      expect(cart.shippingTo.estimated).toBe(true);
      expect(cart.shipping!.amount).toBe('2680000'); // 9.900 + 16.900, to Bogotá

      const placed = await call<PurchaseDto>(buyer, 'POST', '/purchases', {
        from: 'cart',
        newAddress: { ...TEST_ADDRESS, city: 'Pereira', state: 'Risaralda' },
      });
      const shippingOf = (sellerId: string) =>
        placed.body.packs.find((pack) => pack.seller.id === sellerId)!.shipping.amount;
      expect(shippingOf(sellerA.id)).toBe('1690000');
      expect(shippingOf(sellerB.id)).toBe('1290000');
      expect(placed.body.total.amount).toBe('7980000');
    },
  );
});

describe('a package', () => {
  it(
    'opens one package per seller when the purchase is paid, not before',
    {
      meta: {
        validates:
          'Al aprobarse el pago se crea un paquete por vendedor, con sus productos, su número de seguimiento y su fecha límite de despacho.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const [one, two, other] = await Promise.all([
        createListing(ctx, sellerA.id),
        createListing(ctx, sellerA.id),
        createListing(ctx, sellerB.id),
      ]);
      const unpaid = await call<PurchaseDto>(buyer, 'POST', '/purchases', {
        from: 'listing',
        listing: { listingId: one, quantity: 1 },
        newAddress: TEST_ADDRESS,
      });
      const waiting = unpaid.body.packs[0]!.orders[0]!.id;
      expect((await orderOf(buyer, waiting)).shipment).toBeNull();

      const purchase = await buy(buyer, [one, two, other]);
      const shipments = await Promise.all(
        purchase.packs.map(async (pack) => {
          const seen = await Promise.all(pack.orders.map((o) => orderOf(buyer, o.id)));
          // Orders of a pack share the package.
          expect(new Set(seen.map((o) => o.shipment!.id)).size).toBe(1);
          return seen[0]!.shipment!;
        }),
      );
      expect(shipments.map((s) => s.items.length).sort()).toEqual([1, 2]);
      expect(new Set(shipments.map((s) => s.trackingNumber)).size).toBe(2);
      for (const shipment of shipments) {
        expect(shipment).toMatchObject({ status: 'handling', step: 'ready_to_print', late: false });
        expect(shipment.trackingNumber).toMatch(/^MR\d{10}$/);
        expect(Date.parse(shipment.handlingDeadline)).toBeLessThan(
          Date.parse(shipment.estimatedDelivery),
        );
      }
    },
  );

  it(
    'goes from the label to the delivery, and tells the buyer by email',
    {
      meta: {
        validates:
          'El vendedor imprime la etiqueta y despacha; la transportadora avanza sola hasta entregar, y el comprador recibe un correo al salir y otro al llegar.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const purchase = await buy(buyer, [await createListing(ctx, sellerA.id)]);
      const orderId = purchase.packs[0]!.orders[0]!.id;
      const { id } = (await orderOf(sellerA, orderId)).shipment!;

      const tooSoon = await call(sellerA, 'POST', `/shipments/${id}/dispatch`);
      expect(tooSoon.status).toBe(409);
      expect(tooSoon.body.code).toBe('label_not_printed');

      const pdf = await label(sellerA, id);
      expect(pdf.statusCode).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
      expect((await label(sellerA, id)).statusCode).toBe(200); // printing again is fine
      expect((await orderOf(buyer, orderId)).shipment!.status).toBe('ready_to_ship');

      const [first, second] = await Promise.all([
        call<ShipmentDto>(sellerA, 'POST', `/shipments/${id}/dispatch`),
        call<ShipmentDto>(sellerA, 'POST', `/shipments/${id}/dispatch`),
      ]);
      expect([first.status, second.status]).toEqual([200, 200]);
      const shipped = (await orderOf(buyer, orderId)).shipment!;
      expect(shipped).toMatchObject({ status: 'shipped', step: 'picked_up' });
      expect((await label(sellerA, id)).json().code).toBe('label_not_available');

      const carrier = ctx.app.get(ShipmentService);
      await carrier.movePackages();
      expect((await orderOf(buyer, orderId)).shipment!.step).toBe('picked_up'); // too early

      // Two weeks at once: every step is recorded, with the time it happened.
      await dispatchedDaysAgo(id, 14);
      await carrier.movePackages();
      await carrier.movePackages();
      const delivered = (await orderOf(buyer, orderId)).shipment!;
      expect(delivered.status).toBe('delivered');
      // Printing, dispatching and the backdated trip happened out of order: compare as a set.
      expect(delivered.events.map((e) => e.step).sort()).toEqual(
        [
          'ready_to_print',
          'label_printed',
          'picked_up',
          'in_hub',
          'out_for_delivery',
          'delivered',
        ].sort(),
      );
      expect(Date.parse(delivered.deliveredAt!)).toBeLessThan(Date.now() - 5 * DAY);

      await ctx.app.get(OutboxRelay).relayBatch();
      for (const subject of ['Tu compra está en camino', 'Entregamos tu compra']) {
        await waitFor(() =>
          ctx.mailer.sent.find((m) => m.to === buyer.email && m.subject.startsWith(subject)),
        );
      }
      const sent = ctx.mailer.sent.filter(
        (m) => m.to === buyer.email && /en camino|Entregamos/.test(m.subject),
      );
      expect(sent).toHaveLength(2);
    },
  );

  it(
    'is handled only by its seller',
    {
      meta: {
        validates:
          'Solo quien vendió puede imprimir la etiqueta o despachar el paquete; para los demás, incluido el comprador, no existe.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const purchase = await buy(buyer, [await createListing(ctx, sellerA.id)]);
      const { id } = (await orderOf(buyer, purchase.packs[0]!.orders[0]!.id)).shipment!;
      for (const intruder of [buyer, sellerB]) {
        const printed = await label(intruder, id);
        const dispatched = await call(intruder, 'POST', `/shipments/${id}/dispatch`);
        expect([printed.statusCode, dispatched.status]).toEqual([404, 404]);
        expect(dispatched.body.code).toBe('shipment_not_found');
      }
      expect(
        (await ctx.http.inject({ method: 'POST', url: `/api/v1/shipments/${id}/label` }))
          .statusCode,
      ).toBe(401);
    },
  );

  it(
    'loses a cancelled sale, is cancelled when empty, and blocks refunds once shipped',
    {
      meta: {
        validates:
          'Si el vendedor cancela una venta, sale del paquete, y un paquete vacío se cancela; una vez despachado ya no se puede cancelar.',
      },
    },
    async () => {
      const buyer = await signUp(ctx, { verified: true });
      const purchase = await buy(buyer, [
        await createListing(ctx, sellerA.id),
        await createListing(ctx, sellerA.id),
      ]);
      const [first, second] = purchase.packs[0]!.orders.map((o) => o.id);
      const { id } = (await orderOf(sellerA, first!)).shipment!;

      expect(
        (await call(sellerA, 'POST', `/orders/${first}/cancel`, { reason: 'no_stock' })).status,
      ).toBe(200);
      expect((await orderOf(buyer, first!)).shipment).toBeNull();
      const left = (await orderOf(buyer, second!)).shipment!;
      expect(left).toMatchObject({ id, status: 'handling' });
      expect(left.items.map((item) => item.orderId)).toEqual([second]);

      expect(
        (await call(sellerA, 'POST', `/orders/${second}/cancel`, { reason: 'no_stock' })).status,
      ).toBe(200);
      const row = await ctx.prisma.shipment.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('cancelled');
      const dispatched = await call(sellerA, 'POST', `/shipments/${id}/dispatch`);
      expect(dispatched.body.code).toBe('shipment_cancelled');

      const other = await buy(buyer, [await createListing(ctx, sellerA.id)]);
      const shippedOrder = other.packs[0]!.orders[0]!.id;
      const shipment = (await orderOf(sellerA, shippedOrder)).shipment!;
      await label(sellerA, shipment.id);
      await call(sellerA, 'POST', `/shipments/${shipment.id}/dispatch`);
      const refused = await call(sellerA, 'POST', `/orders/${shippedOrder}/cancel`, {
        reason: 'no_stock',
      });
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe('order_already_shipped');
      expect((await orderOf(buyer, shippedOrder)).status).toBe('paid');
    },
  );
});
