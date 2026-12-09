import type { ListingCondition, ListingSummaryDto, MoneyDto } from '@mr/contracts';
import type { ListingSearchFacts } from '../../catalog/index.js';

/**
 * One listing as the search index stores it: flat, denormalised and JSON-friendly.
 * Money is kept as minor units (strings) for display and as a major-unit number for filters.
 */
export interface SearchDocument {
  id: string;
  sellerId: string;
  title: string;
  /** Leaf category. */
  categoryId: string;
  /** [leaf, root], so filtering by either level matches. */
  categoryIds: string[];
  categoryNames: string[];
  brand: string | null;
  /** Major units, for range filters and sorting. */
  price: number;
  priceMinor: string;
  originalPriceMinor: string | null;
  currency: MoneyDto['currency'];
  discountPercent: number | null;
  hasDiscount: boolean;
  freeShipping: boolean;
  condition: ListingCondition;
  availableQuantity: number;
  soldQuantity: number;
  /** 2 for Premium, 1 for Classic: ranks first in relevance order. */
  exposure: number;
  /** Epoch milliseconds. */
  listedAt: number;
  pictureUrl: string | null;
  /** { attributeId: [values] }; variation values in stock are included. */
  attrs: Record<string, string[]>;
}

/** Lowercase, without accents: "Bogotá Teléfono" -> "bogota telefono". */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function toSearchDocument(facts: ListingSearchFacts): SearchDocument {
  const attrs: Record<string, string[]> = {};
  for (const { id, value } of facts.attributes) (attrs[id] ??= []).push(value);
  return {
    id: facts.id,
    sellerId: facts.sellerId,
    title: facts.title,
    categoryId: facts.categoryIds[0]!,
    categoryIds: facts.categoryIds,
    categoryNames: facts.categoryNames,
    brand: attrs.brand?.[0] ?? null,
    price: Number(facts.price.toMajorString()),
    priceMinor: facts.price.amount.toString(),
    originalPriceMinor: facts.originalPrice?.amount.toString() ?? null,
    currency: facts.price.currency,
    discountPercent: facts.discountPercent,
    hasDiscount: facts.discountPercent !== null,
    freeShipping: facts.freeShipping,
    condition: facts.condition as ListingCondition,
    availableQuantity: facts.availableQuantity,
    soldQuantity: facts.soldQuantity,
    exposure: facts.listingType === 'premium' ? 2 : 1,
    listedAt: facts.listedAt.getTime(),
    pictureUrl: facts.pictureUrl,
    attrs,
  };
}

export function toListingSummary(doc: SearchDocument): ListingSummaryDto {
  return {
    id: doc.id,
    title: doc.title,
    price: { amount: doc.priceMinor, currency: doc.currency },
    originalPrice:
      doc.originalPriceMinor === null
        ? null
        : { amount: doc.originalPriceMinor, currency: doc.currency },
    discountPercent: doc.discountPercent,
    freeShipping: doc.freeShipping,
    pictureUrl: doc.pictureUrl,
    condition: doc.condition,
    availableQuantity: doc.availableQuantity,
    categoryId: doc.categoryId,
  };
}
