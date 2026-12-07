import { Money } from '@mr/money';

export const LISTING_TYPES = ['classic', 'premium'] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

/** A selling-fee rule (catalog.fee_rules) for one currency and listing type. */
export interface FeeRule {
  listingType: ListingType;
  /** Root or leaf category; null for the currency's default. */
  categoryId: string | null;
  rateBp: number;
  /** Fixed fee per unit, charged when the price is below `fixedFeeBelow`. */
  fixedFee: Money;
  fixedFeeBelow: Money;
}

/**
 * The rule that applies to a listing: its leaf category's, else its root's, else the default.
 * `categoryIds` is [leaf, root].
 */
export function pickFeeRule(
  rules: readonly FeeRule[],
  listingType: ListingType,
  categoryIds: readonly string[],
): FeeRule | null {
  const ofType = rules.filter((rule) => rule.listingType === listingType);
  for (const categoryId of [...categoryIds, null]) {
    const rule = ofType.find((candidate) => candidate.categoryId === categoryId);
    if (rule) return rule;
  }
  return null;
}

export interface SaleFee {
  /** Fee per unit sold. */
  fee: Money;
  /** The fixed part of `fee`, when the price is low enough to pay it. */
  fixedFee: Money | null;
  /** What the seller keeps per unit (never negative). */
  net: Money;
}

/**
 * Fee per unit: the percentage, rounded half-even to the currency's cash unit (whole pesos for
 * COP), plus the fixed fee for cheap items.
 */
export function saleFee(unitPrice: Money, rule: FeeRule): SaleFee {
  const fixedFee =
    unitPrice.lessThan(rule.fixedFeeBelow) && rule.fixedFee.isPositive() ? rule.fixedFee : null;
  let fee = unitPrice.percentage(rule.rateBp).roundToCashUnit();
  if (fixedFee) fee = fee.add(fixedFee);
  if (fee.greaterThan(unitPrice)) fee = unitPrice;
  return { fee, fixedFee, net: unitPrice.subtract(fee) };
}
