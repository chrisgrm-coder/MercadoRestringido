import { describe, expect, it } from 'vitest';
import { formatMoney, safeNext } from './format';

describe('safeNext', () => {
  it(
    'keeps same-site paths',
    {
      meta: {
        validates: 'Después de iniciar sesión se vuelve a la página del sitio donde se estaba.',
      },
    },
    () => {
      expect(safeNext('/checkout?listing=1&qty=2')).toBe('/checkout?listing=1&qty=2');
    },
  );

  it(
    'refuses other origins and protocol-relative URLs',
    {
      meta: {
        validates:
          'Un enlace manipulado no puede llevar a otro sitio web después de iniciar sesión.',
      },
    },
    () => {
      expect(safeNext('https://evil.example')).toBe('/');
      expect(safeNext('//evil.example')).toBe('/');
      expect(safeNext(undefined, '/account')).toBe('/account');
    },
  );
});

describe('formatMoney', () => {
  it(
    'formats Colombian pesos without zero cents',
    {
      meta: {
        validates: 'Los precios se muestran al estilo colombiano, como $ 1.299.900, sin centavos.',
      },
    },
    () => {
      expect(formatMoney({ amount: '129990000', currency: 'COP' })).toBe('$ 1.299.900');
    },
  );
});
