import { CurrencyMismatchError, divideHalfEven, Money } from './index.js';

const ars = (minor: number) => Money.of(minor, 'ARS');

describe('Money', () => {
  it(
    'adds and subtracts in minor units',
    { meta: { validates: 'Las sumas y restas de dinero son exactas.' } },
    () => {
      expect(ars(1050).add(ars(250)).amount).toBe(1300n);
      expect(ars(1050).subtract(ars(2000)).amount).toBe(-950n);
    },
  );

  it(
    'rejects mixing currencies',
    { meta: { validates: 'No se pueden sumar valores de monedas distintas.' } },
    () => {
      expect(() => ars(1).add(Money.of(1, 'USD'))).toThrow(CurrencyMismatchError);
    },
  );

  it(
    'rejects non-integer minor units',
    { meta: { validates: 'No se aceptan fracciones de centavo en un valor de dinero.' } },
    () => {
      expect(() => Money.of(10.5, 'ARS')).toThrow(RangeError);
    },
  );

  it(
    'parses and prints major units',
    {
      meta: {
        validates:
          'Los montos se leen y escriben con los decimales propios de cada moneda; los mal escritos se rechazan.',
      },
    },
    () => {
      expect(Money.fromMajor('1234.5', 'ARS').amount).toBe(123450n);
      expect(Money.fromMajor('-0.99', 'ARS').amount).toBe(-99n);
      expect(Money.fromMajor('1500', 'CLP').amount).toBe(1500n);
      expect(ars(123456).toMajorString()).toBe('1234.56');
      expect(ars(-5).toMajorString()).toBe('-0.05');
      expect(Money.of(1500, 'CLP').toMajorString()).toBe('1500');
      expect(() => Money.fromMajor('1.234', 'ARS')).toThrow(RangeError);
      expect(() => Money.fromMajor('abc', 'ARS')).toThrow(RangeError);
    },
  );

  it(
    'applies basis-point percentages with half-even rounding',
    {
      meta: {
        validates:
          'Los porcentajes, como las comisiones, se calculan con exactitud y, si hay empate, se redondean al número par.',
      },
    },
    () => {
      // 13 % of 10.00 = 1.30
      expect(ars(1000).percentage(1300).amount).toBe(130n);
      // 50 % of 0.05 = 0.025 -> 0.02 (half to even)
      expect(ars(5).percentage(5000).amount).toBe(2n);
      // 50 % of 0.07 = 0.035 -> 0.04 (half to even)
      expect(ars(7).percentage(5000).amount).toBe(4n);
    },
  );

  it(
    'allocates without losing cents',
    { meta: { validates: 'Al repartir dinero en partes, la suma siempre da el total original.' } },
    () => {
      const parts = ars(1000).splitInto(3);
      expect(parts.map((p) => p.amount)).toEqual([334n, 333n, 333n]);
      expect(Money.sum(parts, 'ARS').amount).toBe(1000n);

      const weighted = ars(10001).allocate([70, 30]);
      expect(weighted.map((p) => p.amount)).toEqual([7001n, 3000n]);

      const withZero = ars(100).allocate([0, 1, 1]);
      expect(withZero.map((p) => p.amount)).toEqual([0n, 50n, 50n]);

      const negative = ars(-1000).splitInto(3);
      expect(Money.sum(negative, 'ARS').amount).toBe(-1000n);
    },
  );

  it(
    'serialises to JSON with a string amount',
    { meta: { validates: 'Los montos viajan entre sistemas sin perder precisión ni su moneda.' } },
    () => {
      const json = ars(9999).toJSON();
      expect(json).toEqual({ amount: '9999', currency: 'ARS' });
      expect(Money.fromJSON(json).equals(ars(9999))).toBe(true);
    },
  );

  it(
    'tells which amount is larger, smaller or zero',
    { meta: { validates: 'Se puede saber qué monto es mayor, menor o cero.' } },
    () => {
      expect(ars(2).greaterThan(ars(1))).toBe(true);
      expect(ars(1).lessThan(ars(2))).toBe(true);
      expect(ars(0).isZero()).toBe(true);
    },
  );

  it(
    'formats with the symbol and separators of the locale',
    {
      meta: {
        validates:
          'Los montos se muestran con el símbolo y los separadores del país, como $1,234.56 en Estados Unidos.',
      },
    },
    () => {
      expect(Money.of(123456, 'USD').format('en-US')).toBe('$1,234.56');
    },
  );

  it(
    'formats Colombian pesos like a storefront',
    {
      meta: {
        validates: 'Los precios en pesos colombianos se muestran como en una tienda: $ 1.299.900.',
      },
    },
    () => {
      const price = Money.fromMajor('1299900', 'COP');
      expect(price.format('es-CO', { hideZeroFraction: true })).toBe('$ 1.299.900');
      expect(price.format('es-CO')).toBe('$ 1.299.900,00');
      expect(Money.of(150, 'COP').format('es-CO', { hideZeroFraction: true })).toBe('$ 1,50');
    },
  );
});

describe('divideHalfEven', () => {
  it.each([
    [5n, 2n, 2n],
    [7n, 2n, 4n],
    [-5n, 2n, -2n],
    [-7n, 2n, -4n],
    [10n, 3n, 3n],
    [11n, 3n, 4n],
    [9n, -2n, -4n],
  ])(
    'divides %s by %s to %s, rounding ties to the even number',
    {
      meta: {
        validates:
          'Las divisiones de dinero redondean al más cercano y, si hay empate, al número par, para no acumular sesgo.',
      },
    },
    (n, d, expected) => {
      expect(divideHalfEven(n, d)).toBe(expected);
    },
  );
});

describe('roundToCashUnit', () => {
  it(
    'rounds COP to whole pesos, half to even, and leaves other currencies alone',
    {
      meta: {
        validates:
          'Los pesos colombianos se redondean a pesos enteros; otras monedas conservan sus centavos.',
      },
    },
    () => {
      expect(Money.of(7_850_050, 'COP').roundToCashUnit().amount).toBe(7_850_000n); // 78.500,50
      expect(Money.of(7_850_150, 'COP').roundToCashUnit().amount).toBe(7_850_200n); // 78.501,50
      expect(Money.of(7_850_051, 'COP').roundToCashUnit().amount).toBe(7_850_100n);
      expect(Money.of(-150, 'COP').roundToCashUnit().amount).toBe(-200n);
      expect(Money.of(1_999, 'USD').roundToCashUnit().amount).toBe(1_999n);
    },
  );
});

describe('negate', () => {
  it(
    'flips the sign and keeps the currency',
    {
      meta: {
        validates:
          'Un monto se puede convertir en su contrario, como un cargo en devolución, sin cambiar de moneda.',
      },
    },
    () => {
      expect(Money.fromMajor('12.5', 'ARS').negate()).toEqual(Money.fromMajor('-12.5', 'ARS'));
      expect(Money.fromMajor('-3', 'COP').negate().amount).toBe(300n);
    },
  );
});
