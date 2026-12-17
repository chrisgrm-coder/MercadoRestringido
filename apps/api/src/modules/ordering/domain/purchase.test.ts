import { Money } from '@mr/money';
import {
  canPayPurchase,
  CHARGE_LOCK_MS,
  chargeInFlight,
  installmentOptions,
  orderStatusFor,
  planPurchase,
  splitByWeight,
} from './purchase.js';

/** Every seller ships from the buyer's own area. */
const local = () => 'local' as const;

const cop = (major: string) => Money.fromMajor(major, 'COP');

describe('planPurchase', () => {
  it(
    'makes one pack per seller in the order they first appear, shipping per pack',
    {
      meta: {
        validates:
          'Una compra a varios vendedores se divide en un paquete por vendedor, y cada paquete paga su propio envío.',
      },
    },
    () => {
      const plan = planPurchase(
        [
          { sellerId: 'b', unitPrice: cop('20000'), quantity: 1 },
          { sellerId: 'a', unitPrice: cop('50000'), quantity: 1 },
          { sellerId: 'b', unitPrice: cop('15000'), quantity: 2 },
        ],
        local,
      );
      expect(plan.packs.map((p) => p.sellerId)).toEqual(['b', 'a']);
      const [b, a] = plan.packs;
      expect(b!.subtotal.toMajorString()).toBe('50000.00');
      expect(b!.shipping.toMajorString()).toBe('9900.00');
      expect(a!.shipping.toMajorString()).toBe('9900.00');
      expect(plan.subtotal.toMajorString()).toBe('100000.00');
      expect(plan.shipping.toMajorString()).toBe('19800.00');
      expect(plan.total.toMajorString()).toBe('119800.00');
    },
  );

  it(
    'splits a pack shipping across its orders by subtotal, in whole pesos, adding up exactly',
    {
      meta: {
        validates:
          'El envío de un paquete se reparte entre sus productos según su valor, en pesos enteros y sin que sobre ni falte dinero.',
      },
    },
    () => {
      const plan = planPurchase(
        [
          { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
          { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
          { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
        ],
        local,
      );
      const shares = plan.packs[0]!.orders.map((o) => o.shipping.toMajorString());
      expect(shares).toEqual(['3300.00', '3300.00', '3300.00']);

      const uneven = planPurchase(
        [
          { sellerId: 'a', unitPrice: cop('10000'), quantity: 1 },
          { sellerId: 'a', unitPrice: cop('20000'), quantity: 1 },
        ],
        local,
      ).packs[0]!;
      const parts = uneven.orders.map((o) => o.shipping);
      expect(parts.map((p) => p.toMajorString())).toEqual(['3300.00', '6600.00']);
      for (const order of uneven.orders) {
        expect(order.total.equals(order.subtotal.add(order.shipping))).toBe(true);
      }
    },
  );

  it(
    'gives free shipping to a pack from the threshold, so its orders ship free too',
    {
      meta: {
        validates:
          'Si el paquete de un vendedor llega a $ 79.900, ninguno de sus productos paga envío.',
      },
    },
    () => {
      const plan = planPurchase(
        [
          { sellerId: 'a', unitPrice: cop('40000'), quantity: 1 },
          { sellerId: 'a', unitPrice: cop('39900'), quantity: 1 },
        ],
        local,
      );
      expect(plan.packs[0]!.shipping.isZero()).toBe(true);
      expect(plan.packs[0]!.orders.every((o) => o.shipping.isZero())).toBe(true);
      // The seller pays it instead, split across the orders to the peso.
      const paid = plan.packs[0]!.orders.map((o) => o.sellerShipping);
      expect(paid.reduce((a, b) => a.add(b)).toMajorString()).toBe('9900.00');
    },
  );

  it(
    'refuses empty purchases and bad quantities',
    { meta: { validates: 'No se puede crear una compra vacía ni con cantidad cero.' } },
    () => {
      expect(() => planPurchase([], local)).toThrow(RangeError);
      expect(() =>
        planPurchase([{ sellerId: 'a', unitPrice: cop('1'), quantity: 0 }], local),
      ).toThrow(RangeError);
    },
  );
});

describe('splitByWeight', () => {
  it(
    'keeps whole pesos and hands the remainder to the first parts',
    {
      meta: {
        validates:
          'Al repartir un valor que no es exacto, los pesos sobrantes van a las primeras partes y el total se conserva.',
      },
    },
    () => {
      const parts = splitByWeight(cop('9900'), [
        cop('1'),
        cop('1'),
        cop('1'),
        cop('1'),
        cop('1'),
        cop('1'),
        cop('1'),
      ]);
      expect(parts.every((p) => p.amount % 100n === 0n)).toBe(true);
      expect(parts.reduce((a, b) => a.add(b)).toMajorString()).toBe('9900.00');
      expect(parts[0]!.toMajorString()).toBe('1415.00');
      expect(parts[6]!.toMajorString()).toBe('1414.00');
    },
  );

  it(
    'splits evenly when every weight is zero and returns zeros for zero',
    {
      meta: {
        validates:
          'Si no hay valores que sirvan de base, el reparto es en partes iguales; repartir cero da cero.',
      },
    },
    () => {
      expect(splitByWeight(cop('100'), [cop('0'), cop('0')]).map((p) => p.toMajorString())).toEqual(
        ['50.00', '50.00'],
      );
      expect(splitByWeight(cop('0'), [cop('5')])[0]!.isZero()).toBe(true);
    },
  );
});

describe('purchase rules', () => {
  it(
    'can be paid while pending or after a rejection only',
    {
      meta: {
        validates:
          'Solo se puede pagar una compra pendiente o con pago rechazado, no una ya pagada o vencida.',
      },
    },
    () => {
      expect(canPayPurchase('pending_payment')).toBe(true);
      expect(canPayPurchase('payment_rejected')).toBe(true);
      expect(canPayPurchase('paid')).toBe(false);
      expect(canPayPurchase('expired')).toBe(false);
    },
  );

  it(
    'treats a charge as in flight for a limited time only',
    {
      meta: {
        validates:
          'Un cobro en curso bloquea otros intentos por un tiempo limitado, para no dejar la compra trabada si algo falla.',
      },
    },
    () => {
      const start = new Date('2026-01-01T00:00:00Z');
      expect(chargeInFlight(null, start)).toBe(false);
      expect(chargeInFlight(start, new Date(start.getTime() + CHARGE_LOCK_MS - 1))).toBe(true);
      expect(chargeInFlight(start, new Date(start.getTime() + CHARGE_LOCK_MS))).toBe(false);
    },
  );

  it(
    'cancels the orders of an expired purchase',
    { meta: { validates: 'Cuando una compra vence sin pago, sus pedidos quedan cancelados.' } },
    () => {
      expect(orderStatusFor('expired')).toBe('cancelled');
      expect(orderStatusFor('paid')).toBe('paid');
    },
  );
});

describe('installmentOptions', () => {
  it(
    'always offers a single payment',
    { meta: { validates: 'Siempre se puede pagar en un solo pago.' } },
    () => {
      expect(installmentOptions(cop('50000'), 1)).toEqual([{ count: 1, amount: cop('50000') }]);
    },
  );

  it(
    'offers interest-free counts up to the maximum, rounding up to whole pesos',
    {
      meta: {
        validates:
          'Las cuotas sin interés se ofrecen hasta el máximo permitido, y el valor de cada una se redondea hacia arriba al peso.',
      },
    },
    () => {
      const options = installmentOptions(cop('100001'), 6);
      expect(options.map((o) => o.count)).toEqual([1, 3, 6]);
      expect(options[1]!.amount).toEqual(cop('33334'));
      expect(options[2]!.amount).toEqual(cop('16667'));
    },
  );
});

describe('orderStatusFor', () => {
  it(
    'keeps orders waiting while the PSP decides, and cancels them on expiry',
    {
      meta: {
        validates:
          'Mientras el medio de pago decide, los pedidos siguen pendientes; si la compra vence, se cancelan.',
      },
    },
    () => {
      expect(orderStatusFor('payment_pending')).toBe('pending_payment');
      expect(orderStatusFor('expired')).toBe('cancelled');
      expect(orderStatusFor('paid')).toBe('paid');
    },
  );
});
