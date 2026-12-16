import { Money } from '@mr/money';
import {
  assertBalanced,
  PLATFORM_FEES,
  PSP_CLEARING,
  refundLines,
  saleLines,
  sellerPending,
  SHIPPING_PAYABLE,
} from './ledger.js';

const cop = (pesos: string) => Money.fromMajor(pesos, 'COP');
const order = {
  sellerId: 's1',
  total: cop('109900'),
  subtotal: cop('100000'),
  shipping: cop('9900'),
  saleFee: cop('13000'),
};
const sum = (lines: { amount: Money }[]) => lines.reduce((t, l) => t + l.amount.amount, 0n);

describe('saleLines', () => {
  it(
    'splits what the buyer paid between seller, fee and shipping, balanced',
    {
      meta: {
        validates:
          'Lo que paga el comprador se reparte entre vendedor, comisión y envío, y las cuentas cuadran exactamente.',
      },
    },
    () => {
      const lines = saleLines(order);
      expect(sum(lines)).toBe(0n);
      const byAccount = new Map(lines.map((l) => [l.account, l.amount]));
      expect(byAccount.get(PSP_CLEARING)).toEqual(cop('109900'));
      expect(byAccount.get(sellerPending('s1'))).toEqual(cop('-87000'));
      expect(byAccount.get(PLATFORM_FEES)).toEqual(cop('-13000'));
      expect(byAccount.get(SHIPPING_PAYABLE)).toEqual(cop('-9900'));
    },
  );

  it(
    'leaves out zero entries (free shipping)',
    {
      meta: {
        validates: 'Una venta con envío gratis no genera un registro contable de envío en cero.',
      },
    },
    () => {
      const lines = saleLines({ ...order, total: cop('100000'), shipping: cop('0') });
      expect(lines.map((l) => l.account)).not.toContain(SHIPPING_PAYABLE);
      expect(sum(lines)).toBe(0n);
    },
  );
});

describe('refundLines', () => {
  it(
    'reverses the sale exactly, so sale + refund nets to zero on every account',
    {
      meta: {
        validates: 'Un reembolso deshace la venta por completo: todas las cuentas vuelven a cero.',
      },
    },
    () => {
      const all = [...saleLines(order), ...refundLines(order)];
      const perAccount = new Map<string, bigint>();
      for (const line of all) {
        perAccount.set(line.account, (perAccount.get(line.account) ?? 0n) + line.amount.amount);
      }
      expect([...perAccount.values()].every((v) => v === 0n)).toBe(true);
    },
  );
});

describe('assertBalanced', () => {
  it(
    'refuses unbalanced or mixed-currency transactions',
    {
      meta: {
        validates: 'No se acepta un movimiento contable vacío, que no cuadre o que mezcle monedas.',
      },
    },
    () => {
      expect(() => assertBalanced([{ account: 'a', amount: cop('1') }])).toThrow(RangeError);
      expect(() =>
        assertBalanced([
          { account: 'a', amount: cop('1') },
          { account: 'b', amount: Money.fromMajor('-1', 'ARS') },
        ]),
      ).toThrow(RangeError);
      expect(() => assertBalanced([])).toThrow(RangeError);
    },
  );
});
