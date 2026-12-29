import { describe, expect, it } from 'vitest';
import { notificationText } from './notifications';

const cop = (amount: string) => ({ amount, currency: 'COP' as const });

describe('notificationText', () => {
  it(
    'writes the sale and the money in Colombian pesos',
    {
      meta: {
        validates:
          'La campana dice "¡Vendiste!" con la cantidad, el producto y el total en pesos colombianos.',
      },
    },
    () => {
      expect(
        notificationText({
          type: 'sale_new',
          params: { title: 'Lámpara', quantity: 2, total: cop('16000000') },
        }),
      ).toEqual({
        title: '¡Vendiste!',
        body: '2 × Lámpara por $\u00a0160.000. Prepara el paquete.',
      });
    },
  );

  it(
    'names the first product of a package and counts the rest',
    {
      meta: {
        validates:
          'Un paquete con varios productos se nombra por el primero y "N productos más", con el día de entrega.',
      },
    },
    () => {
      const shipped = (count: number) =>
        notificationText({
          type: 'package_shipped',
          params: { title: 'Funda', count, estimatedDelivery: '2026-12-31T17:00:00.000Z' },
        }).body;
      expect(shipped(1)).toBe('Funda llega el jueves, 31 de diciembre.');
      expect(shipped(2)).toBe('Funda y 1 producto más llega el jueves, 31 de diciembre.');
      expect(shipped(3)).toBe('Funda y 2 productos más llega el jueves, 31 de diciembre.');
    },
  );

  it(
    'says who cancelled',
    {
      meta: {
        validates:
          'Una venta cancelada dice si la canceló el comprador o el sitio por no despacharla a tiempo.',
      },
    },
    () => {
      const cancelled = (by: 'buyer' | 'system') =>
        notificationText({
          type: 'sale_cancelled',
          params: { title: 'Funda', quantity: 1, by },
        }).title;
      expect(cancelled('buyer')).toBe('No despaches: cancelaron una compra');
      expect(cancelled('system')).toBe('Cancelamos una venta que no despachaste');
    },
  );
});

describe('message notifications', () => {
  it(
    'says who wrote and about what',
    {
      meta: {
        validates:
          'El aviso de un mensaje nuevo dice si escribió el comprador o el vendedor y sobre qué producto.',
      },
    },
    () => {
      expect(
        notificationText({
          type: 'message_received',
          params: { title: 'Silla', count: 1, from: 'buyer' },
        }),
      ).toEqual({ title: 'El comprador te escribió', body: 'Tienes un mensaje sobre Silla.' });
    },
  );
});
