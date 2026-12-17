import type { Money } from '@mr/money';

/**
 * Double-entry bookkeeping. Every movement of money is a transaction whose entries add up to
 * zero: positive amounts are debits, negative ones credits.
 *
 * Accounts:
 * - `psp_clearing` (asset): money the PSP collected for the marketplace.
 * - `seller:<id>:pending` (liability): what the marketplace owes a seller, not released yet.
 * - `seller:<id>:available` (liability): released, the seller may withdraw it.
 * - `platform:fees` (revenue): the marketplace's sale fees.
 * - `shipping:payable` (liability): shipping the buyer paid, owed to the carrier.
 * - `shipping:payable:seller` (liability): the same, when it was free and the seller paid it.
 */
export const PSP_CLEARING = 'psp_clearing';
export const PLATFORM_FEES = 'platform:fees';
export const SHIPPING_PAYABLE = 'shipping:payable';
export const SELLER_SHIPPING_PAYABLE = 'shipping:payable:seller';
export const sellerPending = (sellerId: string) => `seller:${sellerId}:pending`;
export const sellerAvailable = (sellerId: string) => `seller:${sellerId}:available`;

export interface LedgerLine {
  account: string;
  amount: Money;
}

/** The amounts of one order, as its events carry them. */
export interface OrderMoney {
  sellerId: string;
  total: Money;
  subtotal: Money;
  shipping: Money;
  saleFee: Money;
  /** What the seller pays for shipping that is free for the buyer. */
  sellerShipping: Money;
}

/**
 * A paid order: the PSP collected the total; the seller earns the items minus the fee and the
 * shipping they offer for free (pending until released), the marketplace keeps the fee and owes
 * the shipping to the carrier. A seller never ends up owing money for a sale.
 */
export function saleLines(order: OrderMoney): LedgerLine[] {
  const atMost = (amount: Money, limit: Money) => (amount.greaterThan(limit) ? limit : amount);
  const fee = atMost(order.saleFee, order.subtotal);
  const sellerShipping = atMost(order.sellerShipping, order.subtotal.subtract(fee));
  const earned = order.subtotal.subtract(fee).subtract(sellerShipping);
  const lines: LedgerLine[] = [
    { account: PSP_CLEARING, amount: order.total },
    { account: sellerPending(order.sellerId), amount: earned.negate() },
    { account: PLATFORM_FEES, amount: fee.negate() },
    { account: SHIPPING_PAYABLE, amount: order.shipping.negate() },
    { account: SELLER_SHIPPING_PAYABLE, amount: sellerShipping.negate() },
  ];
  const balanced = assertBalanced(lines);
  return balanced.filter((line) => !line.amount.isZero());
}

/** A refunded order reverses its sale exactly: the fee goes back to the seller too. */
export function refundLines(order: OrderMoney): LedgerLine[] {
  return saleLines(order).map((line) => ({ account: line.account, amount: line.amount.negate() }));
}

/** The money of a delivered sale moves from pending to available. */
export function releaseLines(sellerId: string, amount: Money): LedgerLine[] {
  return assertBalanced([
    { account: sellerPending(sellerId), amount },
    { account: sellerAvailable(sellerId), amount: amount.negate() },
  ]);
}

/** Available money leaves through the PSP, towards the seller's bank. */
export function withdrawalLines(sellerId: string, amount: Money): LedgerLine[] {
  return assertBalanced([
    { account: sellerAvailable(sellerId), amount },
    { account: PSP_CLEARING, amount: amount.negate() },
  ]);
}

/** The bank refused a withdrawal: exactly the same money comes back. */
export function withdrawalReturnedLines(sellerId: string, amount: Money): LedgerLine[] {
  return withdrawalLines(sellerId, amount).map((line) => ({
    account: line.account,
    amount: line.amount.negate(),
  }));
}

/** Throws unless the lines add up to zero in one currency. Returns them. */
export function assertBalanced(lines: LedgerLine[]): LedgerLine[] {
  if (lines.length === 0) throw new RangeError('A ledger transaction needs entries');
  const currency = lines[0]!.amount.currency;
  if (lines.some((line) => line.amount.currency !== currency)) {
    throw new RangeError('A ledger transaction uses a single currency');
  }
  const sum = lines.reduce((total, line) => total + line.amount.amount, 0n);
  if (sum !== 0n) throw new RangeError(`Ledger transaction does not balance (off by ${sum})`);
  return lines;
}

/** A seller's balance on a liability account: credits (negative) are what is owed to them. */
export function owedFrom(sumOfEntries: bigint): bigint {
  return -sumOfEntries;
}
