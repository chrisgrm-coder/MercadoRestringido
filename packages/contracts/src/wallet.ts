import { z } from 'zod';
import { MoneySchema } from './common.js';

/**
 * A seller's money, derived from the double-entry ledger.
 *
 * - `pending`: earned on paid sales, not released yet (release comes with deliveries, v0.5).
 * - `available`: can be withdrawn.
 */
export const WalletMovementSchema = z.object({
  id: z.string(),
  type: z.enum(['sale', 'refund']),
  orderId: z.string(),
  description: z.string(),
  /** What the buyer paid for the items (shipping excluded), negative on a refund. */
  gross: MoneySchema,
  /** The marketplace's fee, as a negative amount (positive when a refund gives it back). */
  fee: MoneySchema,
  /** The change in the seller's balance: gross plus fee. */
  net: MoneySchema,
  at: z.string(),
});
export type WalletMovementDto = z.infer<typeof WalletMovementSchema>;

export const WalletSchema = z.object({
  pending: MoneySchema,
  available: MoneySchema,
  movements: z.array(WalletMovementSchema),
});
export type WalletDto = z.infer<typeof WalletSchema>;
