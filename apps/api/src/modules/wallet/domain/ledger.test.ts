import { Money } from '@mr/money';
import {
  assertBalanced,
  PLATFORM_FEES,
  PSP_CLEARING,
  refundLines,
  releaseLines,
  saleLines,
  SELLER_SHIPPING_PAYABLE,
  sellerAvailable,
  sellerPending,
  SHIPPING_PAYABLE,
  withdrawalLines,
  withdrawalReturnedLines,
} from './ledger.js';

const cop = (pesos: string) => Money.fromMajor(pesos, 'COP');
const order = {
  sellerId: 's1',
  total: cop('109900'),
  subtotal: cop('100000'),
  shipping: cop('9900'),
  saleFee: cop('13000'),
  sellerShipping: cop('0'),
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

describe('free shipping', () => {
  const free = { ...order, total: cop('100000'), shipping: cop('0') };

  it(
    'is paid by the seller, out of what they earn',
    {
      meta: {
        validates:
          'Cuando el envío es gratis para el comprador, su costo se descuenta de lo que gana el vendedor.',
      },
    },
    () => {
      const lines = saleLines({ ...free, sellerShipping: cop('16900') });
      expect(sum(lines)).toBe(0n);
      const byAccount = new Map(lines.map((l) => [l.account, l.amount]));
      expect(byAccount.get(sellerPending('s1'))).toEqual(cop('-70100'));
      expect(byAccount.get(SELLER_SHIPPING_PAYABLE)).toEqual(cop('-16900'));
    },
  );

  it(
    'never leaves the seller owing money',
    {
      meta: {
        validates:
          'Un vendedor nunca queda debiendo dinero por una venta, por caro que sea el envío.',
      },
    },
    () => {
      const lines = saleLines({ ...free, sellerShipping: cop('999999') });
      expect(sum(lines)).toBe(0n);
      expect(lines.map((l) => l.account)).not.toContain(sellerPending('s1'));
    },
  );
});

describe('releases and withdrawals', () => {
  it(
    'move the money from pending to available, and out',
    {
      meta: {
        validates:
          'Al liberarse, el dinero pasa de pendiente a disponible; al retirarse, sale del saldo, y si el banco lo rechaza vuelve completo.',
      },
    },
    () => {
      const total = (lines: { account: string; amount: Money }[], account: string) =>
        sum(lines.filter((l) => l.account === account));
      const release = releaseLines('s1', cop('87000'));
      expect(total(release, sellerPending('s1'))).toBe(8_700_000n);
      expect(total(release, sellerAvailable('s1'))).toBe(-8_700_000n);

      const out = withdrawalLines('s1', cop('50000'));
      expect(total(out, sellerAvailable('s1'))).toBe(5_000_000n);
      expect(total(out, PSP_CLEARING)).toBe(-5_000_000n);
      const back = [...out, ...withdrawalReturnedLines('s1', cop('50000'))];
      expect(total(back, sellerAvailable('s1'))).toBe(0n);
      expect(total(back, PSP_CLEARING)).toBe(0n);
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
