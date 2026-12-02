import { z } from 'zod';

/** ISO 4217 currencies the platform supports (mirrors @mr/money). */
export const CurrencyCodeSchema = z.enum(['ARS', 'MXN', 'USD', 'BRL', 'CLP', 'COP']);
export type CurrencyCodeDto = z.infer<typeof CurrencyCodeSchema>;

/** Money on the wire: integer minor units as a string, plus currency. */
export const MoneySchema = z.object({
  amount: z.string().regex(/^-?\d+$/, 'Amount must be an integer number of minor units'),
  currency: CurrencyCodeSchema,
});
export type MoneyDto = z.infer<typeof MoneySchema>;

/** Cursor-based pagination query, used by every list endpoint. */
export const PageQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;

export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });
}

/** RFC 9457 Problem Details, the shape of every API error response. */
export const ProblemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  code: z.string().optional(),
  requestId: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ProblemDetails = z.infer<typeof ProblemDetailsSchema>;
