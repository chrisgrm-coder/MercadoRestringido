import { type CombinationPart, combinationKey } from './variation.js';

/** A business-rule violation with the stable code the API returns. */
export class ListingRuleError extends Error {
  constructor(
    readonly code: string,
    detail: string,
  ) {
    super(detail);
  }
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export type ListingStatus = 'active' | 'paused' | 'closed';
export type StatusAction = 'pause' | 'activate' | 'close';

/**
 * active ⇄ paused, and either can be closed for good. Repeating an action is a no-op.
 * Activating needs stock: a listing with nothing to sell stays paused.
 */
export function nextStatus(
  current: ListingStatus,
  action: StatusAction,
  availableQuantity: number,
): ListingStatus {
  if (current === 'closed') {
    if (action === 'close') return 'closed';
    throw new ListingRuleError('listing_closed', 'A closed listing cannot change; publish again.');
  }
  switch (action) {
    case 'pause':
      return 'paused';
    case 'close':
      return 'closed';
    case 'activate':
      if (availableQuantity <= 0) {
        throw new ListingRuleError('no_stock', 'Add stock before activating the listing.');
      }
      return 'active';
  }
}

// ---------------------------------------------------------------------------
// Attributes and variations
// ---------------------------------------------------------------------------

/** How a leaf category uses an attribute (catalog.category_attributes + attributes). */
export interface CategoryAttributeRule {
  id: string;
  name: string;
  type: string;
  required: boolean;
  isVariation: boolean;
}

export interface AttributeValue {
  attributeId: string;
  value: string;
  /** Parsed number for `number` attributes ("128 GB" -> 128), for range filters. */
  valueNumber: number | null;
}

/** The leading number of a value: "128 GB" -> 128, "6,5 pulgadas" -> 6.5, "Grande" -> null. */
export function attributeNumber(value: string): number | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)/.exec(value);
  return match ? Number(match[1]!.replace(',', '.')) : null;
}

/**
 * Checks the specifications of a listing against its category: only the category's own
 * (non-variation) attributes, each at most once, every required one present, numbers where
 * the attribute is numeric.
 */
export function checkAttributes(
  rules: readonly CategoryAttributeRule[],
  values: readonly { attributeId: string; value: string }[],
): AttributeValue[] {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const seen = new Set<string>();
  const result: AttributeValue[] = [];
  for (const { attributeId, value } of values) {
    const rule = byId.get(attributeId);
    if (!rule || rule.isVariation) {
      throw new ListingRuleError(
        'attribute_not_in_category',
        `The category does not use the attribute "${attributeId}" as a specification.`,
      );
    }
    if (seen.has(attributeId)) {
      throw new ListingRuleError('duplicate_attribute', `"${attributeId}" is given twice.`);
    }
    seen.add(attributeId);
    const valueNumber = rule.type === 'number' ? attributeNumber(value) : null;
    if (rule.type === 'number' && valueNumber === null) {
      throw new ListingRuleError('invalid_attribute_value', `"${rule.name}" must be a number.`);
    }
    result.push({ attributeId, value, valueNumber });
  }
  const missing = rules.find((rule) => rule.required && !rule.isVariation && !seen.has(rule.id));
  if (missing) {
    throw new ListingRuleError('attribute_required', `"${missing.name}" is required.`);
  }
  return result;
}

export interface VariationValue {
  combination: CombinationPart[];
  combinationKey: string;
  availableQuantity: number;
  pictureUrl: string | null;
}

/**
 * Checks variations: every combination uses the same variation attributes of the category
 * (in category order), no combination repeats, and together they have stock.
 */
export function checkVariations(
  rules: readonly CategoryAttributeRule[],
  variations: readonly {
    combination: readonly { attributeId: string; value: string }[];
    availableQuantity: number;
    pictureUrl?: string | undefined;
  }[],
): VariationValue[] {
  if (variations.length === 0) return [];
  const order = new Map(
    rules.filter((rule) => rule.isVariation).map((rule, index) => [rule.id, index]),
  );
  let dimensions: string | null = null;
  const keys = new Set<string>();
  const result = variations.map((variation) => {
    for (const part of variation.combination) {
      if (!order.has(part.attributeId)) {
        throw new ListingRuleError(
          'attribute_not_in_category',
          `The category has no variations by "${part.attributeId}".`,
        );
      }
    }
    const combination = [...variation.combination]
      .sort((a, b) => order.get(a.attributeId)! - order.get(b.attributeId)!)
      .map(({ attributeId, value }) => ({ attributeId, value }));
    let key: string;
    try {
      key = combinationKey(combination);
    } catch {
      throw new ListingRuleError('duplicate_attribute', 'An attribute repeats in a variation.');
    }
    const ids = combination.map((part) => part.attributeId).join(',');
    if (dimensions !== null && dimensions !== ids) {
      throw new ListingRuleError(
        'inconsistent_variations',
        'Every variation must combine the same attributes.',
      );
    }
    dimensions = ids;
    if (keys.has(key)) {
      throw new ListingRuleError('duplicate_variation', 'Two variations have the same values.');
    }
    keys.add(key);
    return {
      combination,
      combinationKey: key,
      availableQuantity: variation.availableQuantity,
      pictureUrl: variation.pictureUrl ?? null,
    };
  });
  if (result.every((variation) => variation.availableQuantity === 0)) {
    throw new ListingRuleError('stock_required', 'Give at least one variation some stock.');
  }
  return result;
}
