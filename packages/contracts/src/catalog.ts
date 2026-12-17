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

/** Most listings in each list of recommendations. */
export const RECOMMENDATIONS_PER_LIST = 6;

/**
 * GET /api/v1/listings/:id/recommendations: other active listings in stock, never the listing
 * itself and never one listing in both lists.
 */
export const ListingRecommendationsSchema = z.object({
  /** More from the same seller, best first. */
  fromSeller: z.array(ListingSummarySchema),
  /** Same category: the leaf first, topped up from its root. */
  related: z.array(ListingSummarySchema),
});
export type ListingRecommendationsDto = z.infer<typeof ListingRecommendationsSchema>;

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
  listingType: z.enum(['classic', 'premium']),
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

// ---------------------------------------------------------------------------
// Selling: listing types, fees and the seller's listings
// ---------------------------------------------------------------------------

/** Classic or Premium: Premium pays a higher fee for more exposure and interest-free installments. */
export const ListingTypeSchema = z.enum(['classic', 'premium']);
export type ListingType = z.infer<typeof ListingTypeSchema>;

export const ListingStatusSchema = z.enum(['active', 'paused', 'closed']);
export type ListingStatus = z.infer<typeof ListingStatusSchema>;

/** GET /api/v1/listing-types: what each type costs for a price in a category. */
export const ListingTypeQuoteQuerySchema = z.object({
  categoryId: z.string().min(1).max(80),
  /** Unit price in minor units of the site currency. */
  price: z.string().regex(/^\d{1,15}$/, 'Use an integer number of minor units'),
});
export type ListingTypeQuoteQuery = z.infer<typeof ListingTypeQuoteQuerySchema>;

export const ListingTypeQuoteSchema = z.object({
  id: ListingTypeSchema,
  /** Percentage fee in basis points (1200 = 12 %). */
  rateBp: z.number().int(),
  /** Fixed fee per unit included in `fee` (cheap items); null when it does not apply. */
  fixedFee: MoneySchema.nullable(),
  /** Fee per unit sold. */
  fee: MoneySchema,
  /** What the seller receives per unit (before shipping). */
  net: MoneySchema,
  /** Interest-free installments the product page offers, if any. */
  installments: z.object({ count: z.number().int(), amount: MoneySchema }).nullable(),
});
export type ListingTypeQuoteDto = z.infer<typeof ListingTypeQuoteSchema>;

export const ListingTypeQuotesSchema = z.object({
  items: z.array(ListingTypeQuoteSchema),
  /** At this price shipping is free for the buyer and the seller pays it, by destination. */
  sellerShipping: z.object({ min: MoneySchema, max: MoneySchema }).nullable(),
});
export type ListingTypeQuotesDto = z.infer<typeof ListingTypeQuotesSchema>;

/** GET /api/v1/categories/:id/attributes: what the listing form asks for in a leaf category. */
export const CategoryAttributeSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['text', 'number', 'boolean']),
  unit: z.string().nullable(),
  required: z.boolean(),
  /** Sold as variations (each combination with its own stock), e.g. Color, Talla. */
  isVariation: z.boolean(),
  /** Values other listings of the category use, as suggestions. */
  suggestedValues: z.array(z.string()),
});
export type CategoryAttributeDto = z.infer<typeof CategoryAttributeSchema>;

export const CategoryAttributesSchema = z.object({
  category: z.object({ id: z.string(), name: z.string() }),
  /** Root-to-leaf path, e.g. Tecnología > Celulares. */
  path: z.array(z.object({ id: z.string(), name: z.string() })),
  items: z.array(CategoryAttributeSchema),
});
export type CategoryAttributesDto = z.infer<typeof CategoryAttributesSchema>;

/** A picture already stored on this site (see the picture upload endpoint). */
export const PictureUrlSchema = z
  .string()
  .max(300)
  .regex(/^\/api\/files\/[A-Za-z0-9/_.-]+$/, 'Upload the picture first');

const AttributeValueInputSchema = z.object({
  attributeId: z.string().min(1).max(40),
  value: z.string().trim().min(1).max(80),
});

export const VariationInputSchema = z.object({
  combination: z.array(AttributeValueInputSchema).min(1).max(3),
  availableQuantity: z.number().int().min(0).max(99_999),
  pictureUrl: PictureUrlSchema.optional(),
});
export type VariationInput = z.infer<typeof VariationInputSchema>;

const ListingTitleSchema = z.string().trim().min(10, 'Use at least 10 characters').max(60);
const ListingDescriptionSchema = z.string().trim().max(5000);

/** POST /api/v1/listings: publish a listing (seller mode). */
export const CreateListingSchema = z.object({
  /** A leaf category. */
  categoryId: z.string().min(1).max(80),
  title: ListingTitleSchema,
  description: ListingDescriptionSchema.default(''),
  condition: ListingConditionSchema,
  listingType: ListingTypeSchema,
  price: MoneySchema,
  /** Previous price, shown struck through; must be higher than `price`. */
  originalPrice: MoneySchema.optional(),
  /** Stock when sold as a single item; with variations, each variation has its own. */
  availableQuantity: z.number().int().min(1).max(99_999).optional(),
  attributes: z.array(AttributeValueInputSchema).max(40).default([]),
  variations: z.array(VariationInputSchema).max(50).default([]),
  /** 1 to 12 pictures; the first one is the cover. */
  pictures: z.array(PictureUrlSchema).min(1, 'Add at least one picture').max(12),
});
export type CreateListingInput = z.infer<typeof CreateListingSchema>;

/**
 * PATCH /api/v1/listings/:id: only the fields sent change. Title and condition are locked
 * once the listing has sales. Variations keep their combinations; only their stock changes.
 */
export const UpdateListingSchema = z
  .object({
    title: ListingTitleSchema.optional(),
    description: ListingDescriptionSchema.optional(),
    condition: ListingConditionSchema.optional(),
    listingType: ListingTypeSchema.optional(),
    price: MoneySchema.optional(),
    /** null removes the discount. */
    originalPrice: MoneySchema.nullable().optional(),
    availableQuantity: z.number().int().min(0).max(99_999).optional(),
    variations: z
      .array(z.object({ id: z.string(), availableQuantity: z.number().int().min(0).max(99_999) }))
      .max(50)
      .optional(),
    attributes: z.array(AttributeValueInputSchema).max(40).optional(),
    pictures: z.array(PictureUrlSchema).min(1).max(12).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Send at least one field to change',
  });
export type UpdateListingInput = z.infer<typeof UpdateListingSchema>;

/** One of the seller's own listings ("Mis publicaciones"). */
export const SellerListingSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: ListingStatusSchema,
  listingType: ListingTypeSchema,
  categoryId: z.string(),
  price: MoneySchema,
  originalPrice: MoneySchema.nullable(),
  availableQuantity: z.number().int(),
  soldQuantity: z.number().int(),
  pictureUrl: z.string().nullable(),
  /** Fee and net amount per unit at the current price. */
  fee: MoneySchema,
  net: MoneySchema,
  /** One unit ships for free, so the seller also pays the shipping. */
  freeShipping: z.boolean(),
  /** With variations, stock is edited per variation. */
  variations: z.array(
    z.object({ id: z.string(), label: z.string(), availableQuantity: z.number().int() }),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SellerListingDto = z.infer<typeof SellerListingSchema>;

export const SellerListingQuerySchema = z.object({
  status: ListingStatusSchema.optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SellerListingQuery = z.infer<typeof SellerListingQuerySchema>;

export const SellerListingPageSchema = z.object({
  items: z.array(SellerListingSchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  /** Listings per status, for the tabs. */
  counts: z.object({
    active: z.number().int(),
    paused: z.number().int(),
    closed: z.number().int(),
  }),
});
export type SellerListingPageDto = z.infer<typeof SellerListingPageSchema>;

/** POST /api/v1/pictures: an uploaded listing picture, ready to use in `pictures`. */
export const PictureSchema = z.object({
  id: z.string(),
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});
export type PictureDto = z.infer<typeof PictureSchema>;
