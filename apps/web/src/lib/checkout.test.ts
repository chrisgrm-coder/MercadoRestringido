import { describe, expect, it } from 'vitest';
import type { CartDto, PurchaseDto } from '@mr/contracts';
import { checkoutHref, paidHref, summaryFromCart, summaryFromPurchase } from './checkout';

const cop = (amount: string) => ({ amount, currency: 'COP' as const });

const item = (id: string, status: 'available' | 'unavailable') => ({
  id,
  listingId: `listing-${id}`,
  variationId: null,
  variationLabel: null,
  title: `Producto ${id}`,
  pictureUrl: null,
  quantity: 1,
  availableQuantity: 3,
  status,
  unitPrice: cop('1000000'),
  previousUnitPrice: null,
  subtotal: cop(status === 'available' ? '1000000' : '0'),
});

describe('checkoutHref', () => {
  it(
    'links to the checkout of a listing and its variation',
    {
      meta: {
        validates:
          '"Comprar ahora" lleva al pago con el producto, la cantidad y la variante elegidos.',
      },
    },
    () => {
      expect(checkoutHref('l1', 2)).toBe('/checkout?listing=l1&qty=2');
      expect(checkoutHref('l1', 1, 'v1')).toBe('/checkout?listing=l1&qty=1&variation=v1');
    },
  );
});

describe('summaryFromCart', () => {
  it(
    'leaves unavailable items and empty packages out',
    {
      meta: { validates: 'El resumen de compra del carrito solo incluye lo que se puede comprar.' },
    },
    () => {
      const cart: CartDto = {
        packages: [
          {
            seller: { id: 's1', nickname: 'TIENDA_UNO' },
            items: [item('a', 'available'), item('b', 'unavailable')],
            subtotal: cop('1000000'),
            shipping: cop('990000'),
            total: cop('1990000'),
            freeShippingFrom: cop('7990000'),
            missingForFreeShipping: cop('6990000'),
            estimatedDelivery: '2026-01-08T04:59:59.999Z',
          },
          {
            seller: { id: 's2', nickname: 'TIENDA_DOS' },
            items: [item('c', 'unavailable')],
            subtotal: cop('0'),
            shipping: cop('0'),
            total: cop('0'),
            freeShippingFrom: cop('7990000'),
            missingForFreeShipping: null,
            estimatedDelivery: null,
          },
        ],
        itemCount: 1,
        subtotal: cop('1000000'),
        shipping: cop('990000'),
        total: cop('1990000'),
        shippingTo: { state: 'Bogotá D.C.', estimated: true },
      };
      const summary = summaryFromCart(cart)!;
      expect(summary.packs).toHaveLength(1);
      expect(summary.packs[0]!.seller).toBe('TIENDA_UNO');
      expect(summary.packs[0]!.items.map((i) => i.key)).toEqual(['a']);
      expect(summary.total).toEqual(cop('1990000'));
    },
  );

  it(
    'gives no summary when nothing can be bought',
    { meta: { validates: 'Si no hay nada que comprar en el carrito, no hay resumen de compra.' } },
    () => {
      expect(
        summaryFromCart({
          packages: [],
          itemCount: 0,
          subtotal: null,
          shipping: null,
          total: null,
          shippingTo: { state: 'Bogotá D.C.', estimated: true },
        }),
      ).toBeNull();
    },
  );
});

describe('paid purchases', () => {
  const order = (id: string, quantity = 1) => ({
    id,
    status: 'paid' as const,
    listingId: 'l',
    title: 'Producto',
    variationLabel: null,
    pictureUrl: null,
    quantity,
    unitPrice: cop('100'),
    shipping: cop('0'),
    total: cop('100'),
  });
  const purchase = (orders: ReturnType<typeof order>[]): PurchaseDto => ({
    id: 'p1',
    status: 'paid',
    source: 'cart',
    subtotal: cop('100'),
    shipping: cop('0'),
    total: cop('100'),
    shippingAddress: { state: 'Antioquia' } as PurchaseDto['shippingAddress'],
    expiresAt: '2026-01-01T00:30:00Z',
    installmentOptions: [{ count: 1, amount: cop('0') }],
    createdAt: '2026-01-01T00:00:00Z',
    paidAt: null,
    packs: [
      {
        id: 'k1',
        seller: { id: 's1', nickname: 'TIENDA' },
        subtotal: cop('100'),
        shipping: cop('0'),
        total: cop('100'),
        estimatedDelivery: '2026-01-08T04:59:59.999Z',
        orders,
      },
    ],
  });

  it(
    'lands on the only order, or on "Mis compras" with several',
    {
      meta: {
        validates:
          'Después de pagar se llega al pedido si es uno solo, o a "Mis compras" si son varios.',
      },
    },
    () => {
      expect(paidHref(purchase([order('o1')]))).toBe('/account/purchases/o1?paid=1');
      expect(paidHref(purchase([order('o1'), order('o2')]))).toBe('/account/purchases?paid=1');
    },
  );

  it(
    'summarises a placed purchase, naming sellers only when asked',
    {
      meta: {
        validates:
          'El resumen de una compra suma bien las unidades y muestra los vendedores solo cuando corresponde.',
      },
    },
    () => {
      const summary = summaryFromPurchase(purchase([order('o1', 2), order('o2')]), true);
      expect(summary.itemCount).toBe(3);
      expect(summary.packs[0]!.seller).toBe('TIENDA');
      expect(summaryFromPurchase(purchase([order('o1')]), false).packs[0]!.seller).toBeNull();
    },
  );
});
