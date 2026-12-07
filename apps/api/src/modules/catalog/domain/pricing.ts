import { cashUnitOf, type CurrencyCode, Money } from '@mr/money';

/**
 * Whole-number discount shown as "% OFF", or null when there is no real discount.
 * Rounded half up: 129.900 instead of 159.900 -> 19 % OFF.
 */
export function discountPercent(price: Money, originalPrice: Money | null): number | null {
  if (!originalPrice || originalPrice.compare(price) <= 0) return null;
  const off = originalPrice.amount - price.amount;
  const percent = Number((off * 200n + originalPrice.amount) / (originalPrice.amount * 2n));
  return percent > 0 ? percent : null;
}

/**
 * Simulated interest-free installments shown on listings ("Mismo precio en 6 cuotas de…").
 * Display only for now; real installment plans arrive with the payments release.
 * Thresholds are major units of the site currency.
 */
const INSTALLMENT_TIERS: Partial<Record<CurrencyCode, [minMajor: string, count: number][]>> = {
  COP: [
    ['1000000', 12],
    ['200000', 6],
    ['60000', 3],
  ],
  ARS: [
    ['300000', 12],
    ['60000', 6],
    ['20000', 3],
  ],
};

export interface InstallmentPlan {
  count: number;
  /**
   * The largest installment, in whole cash units (pesos for COP): remainders go to the first
   * ones, so this is what is shown.
   */
  amount: Money;
}

export function installmentPlan(price: Money): InstallmentPlan | null {
  const tier = INSTALLMENT_TIERS[price.currency]?.find(
    ([min]) => price.compare(Money.fromMajor(min, price.currency)) >= 0,
  );
  if (!tier) return null;
  const [, count] = tier;
  const unit = BigInt(cashUnitOf(price.currency));
  const units = (price.amount + unit - 1n) / unit; // a price with cents counts as the next peso
  const largest = (units + BigInt(count) - 1n) / BigInt(count);
  return { count, amount: Money.of(largest * unit, price.currency) };
}
