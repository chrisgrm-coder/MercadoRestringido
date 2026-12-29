import { cashUnitOf, Money } from '@mr/money';
import type { ShippingZone } from '../../../shared/site/colombia.js';
import { sellerShippingFor, shippingFor } from '../../../shared/site/shipping.js';
import type { OrderStatus } from './order.js';

export type PurchaseStatus =
  'pending_payment' | 'payment_pending' | 'payment_rejected' | 'paid' | 'expired';

/**
 * How long a charge may be "in flight" before another attempt may take over (crash recovery).
 * Measured in database time, never the simulated clock, and well above the PSP timeout (10 s),
 * so a live charge is never taken for an abandoned one.
 */
export const CHARGE_LOCK_MS = 60_000;

/** What a purchase needs to know about each item to price it. */
export interface PurchaseLine {
  sellerId: string;
  unitPrice: Money;
  quantity: number;
}

export interface PlannedOrder<L extends PurchaseLine> {
  line: L;
  subtotal: Money;
  /** This order's share of its pack's shipping. */
  shipping: Money;
  /** The same share of what the seller pays when shipping is free for the buyer. */
  sellerShipping: Money;
  total: Money;
}

export interface PlannedPack<L extends PurchaseLine> {
  sellerId: string;
  zone: ShippingZone;
  orders: PlannedOrder<L>[];
  subtotal: Money;
  shipping: Money;
  total: Money;
}

export interface PurchasePlan<L extends PurchaseLine> {
  packs: PlannedPack<L>[];
  subtotal: Money;
  shipping: Money;
  total: Money;
}

/**
 * Prices a purchase: one pack per seller (in the order sellers first appear), shipping quoted
 * per pack (by the seller's zone) like the cart, and each pack's shipping split across its orders in proportion to
 * their subtotals, so orders add up to their pack and packs to the purchase, to the peso.
 */
export function planPurchase<L extends PurchaseLine>(
  lines: readonly L[],
  zoneOf: (sellerId: string) => ShippingZone,
): PurchasePlan<L> {
  if (lines.length === 0) throw new RangeError('A purchase needs at least one line');
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new RangeError(`Quantity must be a positive integer, got ${line.quantity}`);
    }
  }
  const bySeller = new Map<string, L[]>();
  for (const line of lines) {
    bySeller.set(line.sellerId, [...(bySeller.get(line.sellerId) ?? []), line]);
  }

  const packs = [...bySeller].map(([sellerId, group]): PlannedPack<L> => {
    const subtotals = group.map((line) => line.unitPrice.multiply(line.quantity));
    const subtotal = subtotals.reduce((sum, value) => sum.add(value));
    const zone = zoneOf(sellerId);
    const shipping = shippingFor(subtotal, zone);
    const shares = splitByWeight(shipping, subtotals);
    const sellerShares = splitByWeight(sellerShippingFor(subtotal, zone), subtotals);
    return {
      sellerId,
      zone,
      orders: group.map((line, i) => ({
        line,
        subtotal: subtotals[i]!,
        shipping: shares[i]!,
        sellerShipping: sellerShares[i]!,
        total: subtotals[i]!.add(shares[i]!),
      })),
      subtotal,
      shipping,
      total: subtotal.add(shipping),
    };
  });
  return {
    packs,
    subtotal: packs.map((p) => p.subtotal).reduce((a, b) => a.add(b)),
    shipping: packs.map((p) => p.shipping).reduce((a, b) => a.add(b)),
    total: packs.map((p) => p.total).reduce((a, b) => a.add(b)),
  };
}

/**
 * Splits `amount` in proportion to `weights`, in whole cash units (pesos for COP) when the
 * amount is a whole number of them; the remainder goes to the first parts. The parts always
 * add up to `amount`.
 */
export function splitByWeight(amount: Money, weights: readonly Money[]): Money[] {
  if (weights.length === 0) throw new RangeError('Nothing to split across');
  if (amount.isZero()) return weights.map(() => Money.zero(amount.currency));
  const weighted = weights.map((w) => Number(w.amount));
  const ratios = weighted.some((r) => r > 0) ? weighted : weighted.map(() => 1);
  const unit = BigInt(cashUnitOf(amount.currency));
  const step = amount.amount % unit === 0n ? unit : 1n;
  return Money.of(amount.amount / step, amount.currency)
    .allocate(ratios)
    .map((part) => Money.of(part.amount * step, amount.currency));
}

/** A buyer may (re)try paying only while the purchase waits for a successful payment. */
export function canPayPurchase(status: PurchaseStatus): boolean {
  return status === 'pending_payment' || status === 'payment_rejected';
}

/** Whether another payment attempt is still running (and not abandoned by a crash). */
export function chargeInFlight(chargingSince: Date | null, now: Date): boolean {
  return chargingSince !== null && now.getTime() - chargingSince.getTime() < CHARGE_LOCK_MS;
}

/** The status every order of a purchase takes when the purchase reaches `status`. */
export function orderStatusFor(status: PurchaseStatus): OrderStatus {
  if (status === 'expired') return 'cancelled';
  // While the PSP decides, the orders still wait for their payment.
  return status === 'payment_pending' ? 'pending_payment' : status;
}

/** Installment counts a checkout offers, up to the purchase's interest-free maximum. */
export const INSTALLMENT_COUNTS = [1, 3, 6, 12] as const;

export interface InstallmentOption {
  count: number;
  /** The largest installment, in whole cash units: the first ones take the remainder. */
  amount: Money;
}

export function installmentOptions(total: Money, maxInstallments: number): InstallmentOption[] {
  const unit = BigInt(cashUnitOf(total.currency));
  const units = (total.amount + unit - 1n) / unit;
  return INSTALLMENT_COUNTS.filter((count) => count <= Math.max(1, maxInstallments)).map(
    (count) => ({
      count,
      amount: Money.of(((units + BigInt(count) - 1n) / BigInt(count)) * unit, total.currency),
    }),
  );
}
