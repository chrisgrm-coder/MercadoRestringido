import { Money } from '@mr/money';
import { type CartLine, lineStatus, priceCart } from './cart.js';

/** Every seller ships from the buyer's own area. */
const local = () => 'local' as const;

const cop = (major: string) => Money.fromMajor(major, 'COP');

let counter = 0;
function line(overrides: Partial<CartLine> = {}): CartLine {
  counter++;
  return {
    id: `line-${counter}`,
    sellerId: 'seller-a',
    quantity: 1,
    availableQuantity: 10,
    sellable: true,
    unitPrice: cop('20000'),
    snapshotPrice: overrides.unitPrice ?? cop('20000'),
    addedAt: new Date(Date.UTC(2026, 0, 1, 0, counter)),
    ...overrides,
  };
}

describe('lineStatus', () => {
  it(
    'tells available, short of stock and unavailable lines apart',
    {
      meta: {
        validates:
          'El carrito distingue entre productos disponibles, con menos stock del pedido y no disponibles (pausados o agotados).',
      },
    },
    () => {
      expect(lineStatus({ sellable: true, availableQuantity: 3, quantity: 3 })).toBe('available');
      expect(lineStatus({ sellable: true, availableQuantity: 2, quantity: 3 })).toBe(
        'insufficient_stock',
      );
      expect(lineStatus({ sellable: true, availableQuantity: 0, quantity: 1 })).toBe('unavailable');
      expect(lineStatus({ sellable: false, availableQuantity: 5, quantity: 1 })).toBe(
        'unavailable',
      );
    },
  );
});

describe('priceCart', () => {
  it(
    'makes one package per seller, newest first, each with its own shipping',
    {
      meta: {
        validates:
          'El carrito agrupa los productos en un paquete por vendedor, cada uno con su propio costo de envío y lo que falta para el envío gratis.',
      },
    },
    () => {
      const older = line({ sellerId: 'seller-a', quantity: 2 });
      const newer = line({ sellerId: 'seller-b', unitPrice: cop('100000') });
      const cart = priceCart([older, newer], local);

      expect(cart.packages.map((p) => p.sellerId)).toEqual(['seller-b', 'seller-a']);
      const [b, a] = cart.packages;
      expect(b!.shipping.isZero()).toBe(true); // 100.000 ships for free
      expect(a!.subtotal.toMajorString()).toBe('40000.00');
      expect(a!.shipping.toMajorString()).toBe('9900.00');
      expect(b!.missingForFreeShipping).toBeNull();
      expect(a!.missingForFreeShipping!.toMajorString()).toBe('39900.00'); // 79.900 - 40.000
      expect(cart.itemCount).toBe(3);
      expect(cart.totals!.subtotal.toMajorString()).toBe('140000.00');
      expect(cart.totals!.shipping.toMajorString()).toBe('9900.00');
      expect(cart.totals!.total.toMajorString()).toBe('149900.00');
    },
  );

  it(
    'adds up items of one seller towards free shipping',
    {
      meta: {
        validates:
          'Los productos de un mismo vendedor se suman para alcanzar el envío gratis desde $ 79.900.',
      },
    },
    () => {
      const cart = priceCart(
        [line({ unitPrice: cop('40000') }), line({ unitPrice: cop('39900') })],
        local,
      );
      expect(cart.packages).toHaveLength(1);
      expect(cart.packages[0]!.subtotal.toMajorString()).toBe('79900.00');
      expect(cart.packages[0]!.shipping.isZero()).toBe(true);
    },
  );

  it(
    'shows unavailable lines but leaves them out of the totals',
    {
      meta: {
        validates: 'Los productos no disponibles siguen visibles en el carrito, pero no se cobran.',
      },
    },
    () => {
      const paused = line({ sellerId: 'seller-b', sellable: false });
      const cart = priceCart([line(), paused], local);

      const pausedPackage = cart.packages.find((p) => p.sellerId === 'seller-b')!;
      expect(pausedPackage.lines[0]!.status).toBe('unavailable');
      expect(pausedPackage.total.isZero()).toBe(true);
      expect(pausedPackage.missingForFreeShipping).toBeNull(); // nothing to ship
      expect(cart.itemCount).toBe(1);
      expect(cart.totals!.total.toMajorString()).toBe('29900.00');
    },
  );

  it(
    'has no totals when nothing can be bought',
    {
      meta: { validates: 'Si nada del carrito se puede comprar, no se muestra un total a pagar.' },
    },
    () => {
      const cart = priceCart([line({ availableQuantity: 0 })], local);
      expect(cart.itemCount).toBe(0);
      expect(cart.totals).toBeNull();
      expect(priceCart([], local).totals).toBeNull();
    },
  );

  it(
    'counts only the units left when stock is short',
    {
      meta: {
        validates:
          'Si se pidieron más unidades de las que quedan, el carrito solo suma las disponibles.',
      },
    },
    () => {
      const cart = priceCart([line({ quantity: 5, availableQuantity: 2 })], local);
      const priced = cart.packages[0]!.lines[0]!;
      expect(priced.status).toBe('insufficient_stock');
      expect(priced.billableQuantity).toBe(2);
      expect(priced.subtotal.toMajorString()).toBe('40000.00');
      expect(cart.itemCount).toBe(2);
    },
  );

  it(
    'flags a price that changed since the item was added',
    {
      meta: {
        validates: 'El carrito marca los productos cuyo precio cambió desde que se agregaron.',
      },
    },
    () => {
      const cart = priceCart(
        [line({ unitPrice: cop('18000'), snapshotPrice: cop('20000') })],
        local,
      );
      expect(cart.packages[0]!.lines[0]!.priceChanged).toBe(true);
    },
  );
});
