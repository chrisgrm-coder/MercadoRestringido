import type { Money } from '@mr/money';

/**
 * Double-entry bookkeeping. Every movement of money is a transaction whose entries add up to
 * zero: positive amounts are debits, negative ones credits.
 *
 * Accounts:
 * - `psp_clearing` (asset): money the PSP collected for the marketplace.
 * - `seller:<id>:pending` (liability): what the marketplace owes a seller, not released yet.
 * - `seller:<id>:available` (liability): released, the seller may withdraw it (v0.5).
 * - `platform:fees` (revenue): the marketplace's sale fees.
 * - `shipping:payable` (liability): shipping the buyer paid, owed to the carrier.
 */
export const PSP_CLEARING = 'psp_clearing';
export const PLATFORM_FEES = 'platform:fees';
export const SHIPPING_PAYABLE = 'shipping:payable';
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
}

/**
 * A paid order: the PSP collected the total; the seller earns the items minus the fee (pending
 * until released), the marketplace keeps the fee and owes the shipping to the carrier.
 */
export function saleLines(order: OrderMoney): LedgerLine[] {
  const fee = order.saleFee.greaterThan(order.subtotal) ? order.subtotal : order.saleFee;
  const lines: LedgerLine[] = [
    { account: PSP_CLEARING, amount: order.total },
    { account: sellerPending(order.sellerId), amount: order.subtotal.subtract(fee).negate() },
    { account: PLATFORM_FEES, amount: fee.negate() },
    { account: SHIPPING_PAYABLE, amount: order.shipping.negate() },
  ];
  const balanced = assertBalanced(lines);
  return balanced.filter((line) => !line.amount.isZero());
}

/** A refunded order reverses its sale exactly: the fee goes back to the seller too. */
export function refundLines(order: OrderMoney): LedgerLine[] {
  return saleLines(order).map((line) => ({ account: line.account, amount: line.amount.negate() }));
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
