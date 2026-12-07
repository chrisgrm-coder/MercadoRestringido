import { z } from 'zod';
import { MoneySchema } from './common.js';

export const ListingConditionSchema = z.enum(['new', 'used']);
export type ListingCondition = z.infer<typeof ListingConditionSchema>;

const CategoryNodeSchema = z.object({
  id: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
});

/** A category with its direct children (the tree is two levels deep). */
export const CategorySchema = CategoryNodeSchema.extend({
  children: z.array(CategoryNodeSchema).optional(),
});
export type CategoryDto = z.infer<typeof CategorySchema>;

export const CategoryTreeSchema = z.object({ items: z.array(CategorySchema) });
export type CategoryTreeDto = z.infer<typeof CategoryTreeSchema>;

export const ListingSortSchema = z.enum(['relevance', 'price_asc', 'price_desc', 'newest']);
export type ListingSort = z.infer<typeof ListingSortSchema>;

/** An attribute filter in a query string: `attr=brand:Nova` (one value per attribute). */
export const AttributeFilterSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}:.{1,80}$/, 'Use attributeId:value');

const flag = z
  .enum(['1', 'true'])
  .transform(() => true)
  .optional();

/** Search and browse query. Page-numbered, like a result grid. Prices are in major units. */
export const ListingQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().max(80).optional(),
  priceMin: z.coerce.number().int().min(0).optional(),
  priceMax: z.coerce.number().int().min(0).optional(),
  condition: ListingConditionSchema.optional(),
  /** `free`: only listings that ship for free. */
  shipping: z.enum(['free']).optional(),
  /** `1`: only discounted listings. */
  discount: flag,
  /** Repeatable: `attr=brand:Nova&attr=size:40`. */
  attr: z.preprocess(
    (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
    z.array(AttributeFilterSchema).max(10),
  ),
  sort: ListingSortSchema.default('relevance'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(24),
});
export type ListingQuery = z.infer<typeof ListingQuerySchema>;

export const ListingSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  price: MoneySchema,
  pictureUrl: z.string().nullable(),
  condition: ListingConditionSchema,
  availableQuantity: z.number().int(),
  categoryId: z.string(),
  /** Price before the discount, shown struck through; null without a discount. */
  originalPrice: MoneySchema.nullable(),
  discountPercent: z.number().int().nullable(),
  freeShipping: z.boolean(),
});
export type ListingSummaryDto = z.infer<typeof ListingSummarySchema>;

export const FacetKindSchema = z.enum([
  'category',
  'condition',
  'shipping',
  'discount',
  'attribute',
]);
export type FacetKind = z.infer<typeof FacetKindSchema>;

/** A filter group with result counts per value, like the sidebar of a search page. */
export const FacetSchema = z.object({
  /** Query parameter to set: `category`, `condition`, `shipping`, `discount` or `attr`. */
  kind: FacetKindSchema,
  /** Attribute id for attribute facets, else the kind. */
  id: z.string(),
  /** Display name for attribute facets (catalog data); null for fixed facets. */
  name: z.string().nullable(),
  values: z.array(
    z.object({
      /** Raw value for the query string (for attributes, without the `id:` prefix). */
      value: z.string(),
      /** Display text: category name or attribute value; raw value for fixed facets. */
      label: z.string(),
      count: z.number().int(),
    }),
  ),
});
export type FacetDto = z.infer<typeof FacetSchema>;

/** A suggested price range (major units). An open end is null. */
export const PriceRangeSchema = z.object({
  min: z.number().int().nullable(),
  max: z.number().int().nullable(),
  count: z.number().int(),
});
export type PriceRangeDto = z.infer<typeof PriceRangeSchema>;

/** A filter in effect, so the page can show it as a removable chip. */
export const AppliedFilterSchema = z.object({
  /** Query parameter: `category`, `condition`, `shipping`, `discount`, `price` or `attr`. */
  param: z.enum(['category', 'condition', 'shipping', 'discount', 'price', 'attr']),
  /** Raw value (for `attr`, the full `id:value`; for `price`, `min-max`). */
  value: z.string(),
  /** Display text when it comes from data (category or attribute names); else null. */
  label: z.string().nullable(),
});
export type AppliedFilterDto = z.infer<typeof AppliedFilterSchema>;

export const ListingPageSchema = z.object({
  items: z.array(ListingSummarySchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  facets: z.array(FacetSchema),
  priceRanges: z.array(PriceRangeSchema),
  appliedFilters: z.array(AppliedFilterSchema),
});
export type ListingPageDto = z.infer<typeof ListingPageSchema>;

/** One attribute value of a variation: { attributeId: 'size', value: '40' }. */
export const CombinationPartSchema = z.object({ attributeId: z.string(), value: z.string() });

/** A buyable version of a listing (size, colour…) with its own stock and picture. */
export const VariationSchema = z.object({
  id: z.string(),
  combination: z.array(CombinationPartSchema),
  availableQuantity: z.number().int(),
  pictureUrl: z.string().nullable(),
});
export type VariationDto = z.infer<typeof VariationSchema>;

export const ListingDetailSchema = ListingSummarySchema.extend({
  description: z.string(),
  soldQuantity: z.number().int(),
  pictures: z.array(z.string()),
  /** Root-to-leaf category path, for breadcrumbs. */
  categoryPath: z.array(z.object({ id: z.string(), name: z.string() })),
  seller: z.object({ id: z.string(), nickname: z.string() }),
  status: z.enum(['active', 'paused', 'closed']),
  /** Specifications ("Características"), in the category's display order. */
  attributes: z.array(z.object({ id: z.string(), name: z.string(), value: z.string() })),
  /** The attributes a buyer picks (e.g. Color, Talla), with every value offered. */
  variationAttributes: z.array(
    z.object({ id: z.string(), name: z.string(), values: z.array(z.string()) }),
  ),
  /** Empty when the listing is sold as a single item. */
  variations: z.array(VariationSchema),
  /** Simulated interest-free installments ("Mismo precio en 6 cuotas de…"). */
  installments: z.object({ count: z.number().int(), amount: MoneySchema }).nullable(),
});
export type ListingDetailDto = z.infer<typeof ListingDetailSchema>;

export const SearchSuggestionQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
});
export type SearchSuggestionQuery = z.infer<typeof SearchSuggestionQuerySchema>;

export const SearchSuggestionsSchema = z.object({
  items: z.array(z.object({ text: z.string() })),
});
export type SearchSuggestionsDto = z.infer<typeof SearchSuggestionsSchema>;
