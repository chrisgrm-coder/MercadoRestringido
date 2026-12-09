import { cashUnitOf, type CurrencyCode, exponentOf, isCurrencyCode } from './currency.js';

/** Basis points: 1 bp = 0.01 %, so 10_000 bps = 100 %. Used for fees and rates. */
export type BasisPoints = number;

export class CurrencyMismatchError extends Error {
  constructor(a: CurrencyCode, b: CurrencyCode) {
    super(`Currency mismatch: ${a} vs ${b}`);
    this.name = 'CurrencyMismatchError';
  }
}

export interface MoneyJSON {
  /** Amount in minor units (e.g. cents) as a decimal string, to survive JSON safely. */
  amount: string;
  currency: CurrencyCode;
}

/**
 * Immutable money value object.
 *
 * Amounts are stored as integer minor units (`bigint`), never floats. Every operation
 * that can produce fractions (percentages) rounds explicitly with round-half-even
 * ("banker's rounding"), and `allocate` distributes remainders so the parts always
 * add up exactly to the original amount.
 */
export class Money {
  private constructor(
    readonly amount: bigint,
    readonly currency: CurrencyCode,
  ) {}

  static of(minorUnits: bigint | number, currency: CurrencyCode): Money {
    if (typeof minorUnits === 'number' && !Number.isSafeInteger(minorUnits)) {
      throw new RangeError(`Money.of expects an integer number of minor units, got ${minorUnits}`);
    }
    return new Money(BigInt(minorUnits), currency);
  }

  static zero(currency: CurrencyCode): Money {
    return new Money(0n, currency);
  }

  /** Parses a major-unit decimal string such as "1234.5" or "-0.99". */
  static fromMajor(value: string, currency: CurrencyCode): Money {
    const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(value.trim());
    if (!match) throw new RangeError(`Invalid money amount: "${value}"`);
    const [, sign, whole = '0', fraction = ''] = match;
    const exponent = exponentOf(currency);
    if (fraction.length > exponent) {
      throw new RangeError(`"${value}" has more than ${exponent} decimals for ${currency}`);
    }
    const minor = BigInt(whole + fraction.padEnd(exponent, '0'));
    return new Money(sign ? -minor : minor, currency);
  }

  static fromJSON(json: MoneyJSON): Money {
    if (!isCurrencyCode(json.currency)) throw new RangeError(`Unknown currency ${json.currency}`);
    return new Money(BigInt(json.amount), json.currency);
  }

  static sum(values: readonly Money[], currency: CurrencyCode): Money {
    return values.reduce((acc, value) => acc.add(value), Money.zero(currency));
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount + other.amount, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.amount - other.amount, this.currency);
  }

  /** The same amount with the opposite sign (ledger credits, reversals). */
  negate(): Money {
    return new Money(-this.amount, this.currency);
  }

  /** Multiplies by an integer quantity (e.g. unit price x units). */
  multiply(quantity: number): Money {
    if (!Number.isSafeInteger(quantity)) {
      throw new RangeError(`multiply expects an integer quantity, got ${quantity}`);
    }
    return new Money(this.amount * BigInt(quantity), this.currency);
  }

  /** Applies a rate in basis points (e.g. a 13 % fee = 1300 bps), rounding half-even. */
  percentage(bps: BasisPoints): Money {
    if (!Number.isInteger(bps)) throw new RangeError(`Basis points must be an integer, got ${bps}`);
    return new Money(divideHalfEven(this.amount * BigInt(bps), 10_000n), this.currency);
  }

  /** Rounds half-even to the currency's cash unit (whole pesos for COP). */
  roundToCashUnit(): Money {
    const unit = BigInt(cashUnitOf(this.currency));
    if (unit === 1n) return this;
    return new Money(divideHalfEven(this.amount, unit) * unit, this.currency);
  }

  /**
   * Splits the amount proportionally to `ratios` without losing a single minor unit.
   * Remainders go to the first parts, so `Money.of(1000, 'ARS').allocate([1, 1, 1])`
   * gives 334 + 333 + 333.
   */
  allocate(ratios: readonly number[]): Money[] {
    if (ratios.length === 0) throw new RangeError('allocate needs at least one ratio');
    if (ratios.some((r) => !Number.isSafeInteger(r) || r < 0)) {
      throw new RangeError('Ratios must be non-negative integers');
    }
    const total = ratios.reduce((a, b) => a + b, 0);
    if (total === 0) throw new RangeError('Ratios must not all be zero');

    const totalBig = BigInt(total);
    const parts = ratios.map((ratio) => (this.amount * BigInt(ratio)) / totalBig);
    let remainder = this.amount - parts.reduce((a, b) => a + b, 0n);
    const step = remainder >= 0n ? 1n : -1n;
    for (let i = 0; remainder !== 0n; i = (i + 1) % parts.length) {
      if (ratios[i] === 0) continue;
      parts[i] = (parts[i] ?? 0n) + step;
      remainder -= step;
    }
    return parts.map((part) => new Money(part, this.currency));
  }

  /** Splits into `count` equal installments; the first installments absorb the remainder. */
  splitInto(count: number): Money[] {
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new RangeError(`splitInto expects a positive integer, got ${count}`);
    }
    return this.allocate(Array.from({ length: count }, () => 1));
  }

  isZero(): boolean {
    return this.amount === 0n;
  }

  isNegative(): boolean {
    return this.amount < 0n;
  }

  isPositive(): boolean {
    return this.amount > 0n;
  }

  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    if (this.amount === other.amount) return 0;
    return this.amount < other.amount ? -1 : 1;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amount === other.amount;
  }

  greaterThan(other: Money): boolean {
    return this.compare(other) === 1;
  }

  lessThan(other: Money): boolean {
    return this.compare(other) === -1;
  }

  /** Major-unit decimal string, e.g. 123456n ARS -> "1234.56". */
  toMajorString(): string {
    const exponent = exponentOf(this.currency);
    const negative = this.amount < 0n;
    const digits = (negative ? -this.amount : this.amount).toString().padStart(exponent + 1, '0');
    const whole = exponent === 0 ? digits : digits.slice(0, -exponent);
    const fraction = exponent === 0 ? '' : `.${digits.slice(-exponent)}`;
    return `${negative ? '-' : ''}${whole}${fraction}`;
  }

  /**
   * Locale-aware display string, e.g. "$1,234.56".
   * `hideZeroFraction` drops ",00" on whole amounts, as storefronts do ("$ 1.299.900").
   */
  format(locale = 'en-US', options: { hideZeroFraction?: boolean } = {}): string {
    const exponent = exponentOf(this.currency);
    const whole = exponent === 0 || this.amount % 10n ** BigInt(exponent) === 0n;
    const digits = options.hideZeroFraction && whole ? 0 : exponent;
    // Intl accepts decimal strings, which keeps full precision for large amounts.
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: this.currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    return formatter.format(this.toMajorString() as Intl.StringNumericLiteral);
  }

  toJSON(): MoneyJSON {
    return { amount: this.amount.toString(), currency: this.currency };
  }

  toString(): string {
    return `${this.toMajorString()} ${this.currency}`;
  }

  private assertSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency);
    }
  }
}

/** Integer division of `numerator / denominator`, rounded half to even. */
export function divideHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError('Division by zero');
  if (denominator < 0n) return divideHalfEven(-numerator, -denominator);
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) return quotient;
  const twiceRemainder = (remainder < 0n ? -remainder : remainder) * 2n;
  const direction = numerator < 0n ? -1n : 1n;
  if (twiceRemainder > denominator) return quotient + direction;
  if (twiceRemainder < denominator) return quotient;
  return quotient % 2n === 0n ? quotient : quotient + direction;
}
