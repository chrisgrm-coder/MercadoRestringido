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

/** Search and browse query. Page-numbered, like a result grid. */
export const ListingQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().max(80).optional(),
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
});
export type ListingSummaryDto = z.infer<typeof ListingSummarySchema>;

export const ListingPageSchema = z.object({
  items: z.array(ListingSummarySchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
});
export type ListingPageDto = z.infer<typeof ListingPageSchema>;

export const ListingDetailSchema = ListingSummarySchema.extend({
  description: z.string(),
  soldQuantity: z.number().int(),
  pictures: z.array(z.string()),
  /** Root-to-leaf category path, for breadcrumbs. */
  categoryPath: z.array(z.object({ id: z.string(), name: z.string() })),
  seller: z.object({ id: z.string(), nickname: z.string() }),
  status: z.enum(['active', 'paused', 'closed']),
});
export type ListingDetailDto = z.infer<typeof ListingDetailSchema>;
