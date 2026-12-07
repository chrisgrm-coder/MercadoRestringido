import type {
  CategoryAttributeDto,
  CategoryAttributesDto,
  CreateListingInput,
  ListingCondition,
  ListingType,
  PictureDto,
} from '@mr/contracts';
import {
  type CombinationPart,
  combinations,
  comboKey,
  MAX_VARIATIONS,
  parseUnits,
  pesosToMinor,
  siteMoney,
  TITLE_MAX,
  TITLE_MIN,
} from '@/lib/listing-form';

/** Everything the listing wizard collects before publishing. Plain strings as typed. */
export interface Draft {
  category: CategoryAttributesDto | null;
  /** Specification values by attribute id. */
  specs: Record<string, string>;
  hasVariations: boolean;
  /** Chosen values of each variation attribute. */
  dimensions: Record<string, string[]>;
  /** Stock typed for each combination, by `comboKey`. */
  variationStock: Record<string, string>;
  title: string;
  condition: ListingCondition;
  description: string;
  price: string;
  originalPrice: string;
  stock: string;
  listingType: ListingType;
  pictures: PictureDto[];
}

export const EMPTY_DRAFT: Draft = {
  category: null,
  specs: {},
  hasVariations: false,
  dimensions: {},
  variationStock: {},
  title: '',
  condition: 'new',
  description: '',
  price: '',
  originalPrice: '',
  stock: '1',
  listingType: 'classic',
  pictures: [],
};

/** Error keys per field; the step components map them to dictionary messages. */
export type DraftErrors = Record<string, string>;

export function specAttributes(draft: Draft): CategoryAttributeDto[] {
  return draft.category?.items.filter((attribute) => !attribute.isVariation) ?? [];
}

export function variationAttributes(draft: Draft): CategoryAttributeDto[] {
  return draft.category?.items.filter((attribute) => attribute.isVariation) ?? [];
}

/** The combinations the seller is offering (empty without variations). */
export function draftCombinations(draft: Draft): CombinationPart[][] {
  if (!draft.hasVariations) return [];
  return combinations(
    variationAttributes(draft).map((attribute) => ({
      attributeId: attribute.id,
      values: draft.dimensions[attribute.id] ?? [],
    })),
  );
}

/** Total stock: the sum of the combinations', or the single stock. */
export function totalStock(draft: Draft): number {
  if (!draft.hasVariations) return parseUnits(draft.stock) ?? 0;
  return draftCombinations(draft).reduce(
    (sum, combination) =>
      sum + (parseUnits(draft.variationStock[comboKey(combination)] ?? '') ?? 0),
    0,
  );
}

export function validateAttributes(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  for (const attribute of specAttributes(draft)) {
    const value = draft.specs[attribute.id]?.trim() ?? '';
    if (attribute.required && !value) errors[attribute.id] = 'required';
    else if (value && attribute.type === 'number' && !/^\s*\d+([.,]\d+)?/.test(value)) {
      errors[attribute.id] = 'number';
    }
  }
  if (draft.hasVariations) {
    const combos = draftCombinations(draft);
    if (combos.length === 0) errors.variations = 'noCombinations';
    else if (combos.length > MAX_VARIATIONS) errors.variations = 'tooMany';
    else if (totalStock(draft) === 0) errors.variations = 'stock';
  }
  return errors;
}

export function validateDetails(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) errors.title = 'title';
  const price = pesosToMinor(draft.price);
  if (!price) errors.price = 'price';
  if (draft.originalPrice.trim()) {
    const original = pesosToMinor(draft.originalPrice);
    if (!original || !price || BigInt(original) <= BigInt(price)) errors.originalPrice = 'original';
  }
  if (!draft.hasVariations) {
    const stock = parseUnits(draft.stock);
    if (!stock) errors.stock = 'stock';
  }
  return errors;
}

/** The API request for a complete draft (call after the step validations pass). */
export function toCreateListing(draft: Draft): CreateListingInput {
  if (!draft.category) throw new Error('The draft has no category');
  const originalPrice = draft.originalPrice.trim() ? pesosToMinor(draft.originalPrice) : null;
  return {
    categoryId: draft.category.category.id,
    title: draft.title.trim(),
    description: draft.description.trim(),
    condition: draft.condition,
    listingType: draft.listingType,
    price: siteMoney(pesosToMinor(draft.price)!),
    ...(originalPrice ? { originalPrice: siteMoney(originalPrice) } : {}),
    ...(draft.hasVariations ? {} : { availableQuantity: parseUnits(draft.stock)! }),
    attributes: specAttributes(draft)
      .map((attribute) => ({
        attributeId: attribute.id,
        value: draft.specs[attribute.id]?.trim() ?? '',
      }))
      .filter((attribute) => attribute.value !== ''),
    variations: draftCombinations(draft).map((combination) => ({
      combination,
      availableQuantity: parseUnits(draft.variationStock[comboKey(combination)] ?? '') ?? 0,
    })),
    pictures: draft.pictures.map((picture) => picture.url),
  };
}
