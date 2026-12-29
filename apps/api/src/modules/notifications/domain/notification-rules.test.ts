import {
  messageSent,
  orderCancelled,
  packageMoved,
  paymentSettled,
  purchasePaid,
  salePaid,
  withdrawalResolved,
} from './notification-rules.js';

const cop = (amount: string) => ({ amount, currency: 'COP' });
const order = {
  orderId: 'o1',
  buyerId: 'buyer',
  sellerId: 'seller',
  title: 'Funda antigolpes',
  quantity: 2,
  total: cop('5990000'),
};

describe('notification rules', () => {
  it(
    'tells the seller about a sale and links to it',
    {
      meta: {
        validates:
          'Cuando le pagan una venta, el vendedor recibe "¡Vendiste!" con el enlace a esa venta.',
      },
    },
    () => {
      expect(salePaid(order)).toEqual([
        {
          userId: 'seller',
          type: 'sale_new',
          params: { title: 'Funda antigolpes', quantity: 2, total: cop('5990000') },
          link: '/account/sales/o1',
        },
      ]);
    },
  );

  it(
    'links a purchase of several products to the list of purchases',
    {
      meta: {
        validates:
          'Una compra de un solo producto lleva a su detalle; una de varios, a "Mis compras".',
      },
    },
    () => {
      const items = [
        { orderId: 'o1', title: 'Funda' },
        { orderId: 'o2', title: 'Cargador' },
      ];
      const [many] = purchasePaid({ buyerId: 'buyer', total: cop('100'), items });
      expect(many).toMatchObject({
        params: { title: 'Funda', count: 2 },
        link: '/account/purchases',
      });
      const [one] = purchasePaid({ buyerId: 'buyer', total: cop('100'), items: items.slice(0, 1) });
      expect(one!.link).toBe('/account/purchases/o1');
    },
  );

  it(
    'notifies the buyer when the package leaves and arrives, not in between',
    {
      meta: {
        validates:
          'El comprador recibe un aviso cuando su paquete sale y cuando llega; los pasos intermedios no avisan.',
      },
    },
    () => {
      const shipment = (step: string) => ({
        buyerId: 'buyer',
        step,
        estimatedDelivery: '2026-12-30T17:00:00.000Z',
        items: [{ orderId: 'o1', title: 'Funda' }],
      });
      expect(packageMoved(shipment('label_printed'))).toEqual([]);
      expect(packageMoved(shipment('in_transit'))).toEqual([]);
      expect(packageMoved(shipment('picked_up'))[0]).toMatchObject({
        type: 'package_shipped',
        params: { estimatedDelivery: '2026-12-30T17:00:00.000Z' },
      });
      expect(packageMoved(shipment('delivered'))[0]!.type).toBe('package_delivered');
    },
  );

  it(
    'tells the other side about a cancellation, and both when the site cancels',
    {
      meta: {
        validates:
          'Si cancela el comprador se avisa al vendedor, si cancela el vendedor se avisa al comprador, y si la cancela el sitio por no despachar se avisa a los dos.',
      },
    },
    () => {
      const who = (cancelledBy: 'buyer' | 'seller' | 'system') =>
        orderCancelled({ ...order, cancelledBy }).map(({ userId, type }) => [userId, type]);
      expect(who('buyer')).toEqual([['seller', 'sale_cancelled']]);
      expect(who('seller')).toEqual([['buyer', 'purchase_cancelled']]);
      expect(who('system')).toEqual([
        ['seller', 'sale_cancelled'],
        ['buyer', 'purchase_cancelled'],
      ]);
    },
  );

  it(
    'only notifies a rejected pending payment',
    {
      meta: {
        validates:
          'Si un pago en proceso se rechaza, el comprador recibe un aviso; si se aprueba, el aviso es el de la compra confirmada.',
      },
    },
    () => {
      expect(paymentSettled({ payerId: 'buyer', status: 'approved' })).toEqual([]);
      expect(paymentSettled({ payerId: 'buyer', status: 'rejected' })[0]!.type).toBe(
        'payment_rejected',
      );
    },
  );

  it(
    'tells the seller how a withdrawal ended',
    {
      meta: {
        validates:
          'El vendedor recibe un aviso cuando su retiro llega al banco y otro si el banco lo rechaza.',
      },
    },
    () => {
      const withdrawal = (status: 'paid' | 'rejected') =>
        withdrawalResolved({
          sellerId: 'seller',
          status,
          amount: cop('100'),
          bank: 'Banco Sabana',
          lastFour: '1234',
        });
      expect(withdrawal('paid')[0]).toMatchObject({
        type: 'withdrawal_paid',
        link: '/account/wallet',
      });
      expect(withdrawal('rejected')[0]!.type).toBe('withdrawal_rejected');
    },
  );
});

describe('message notifications', () => {
  it(
    'sends the other side to the conversation on their own page',
    {
      meta: {
        validates:
          'Un mensaje del comprador lleva al vendedor a su venta, y uno del vendedor lleva al comprador a su compra, directo a la conversación.',
      },
    },
    () => {
      const message = (from: 'buyer' | 'seller') =>
        messageSent({ recipientId: 'other', from, title: 'Funda', count: 1, orderId: 'o1' })[0]!;
      expect(message('buyer')).toMatchObject({
        userId: 'other',
        type: 'message_received',
        params: { from: 'buyer' },
        link: '/account/sales/o1#messages',
      });
      expect(message('seller').link).toBe('/account/purchases/o1#messages');
    },
  );
});
