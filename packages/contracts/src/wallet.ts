import { z } from 'zod';
import { MoneySchema } from './common.js';

export const WALLET_MOVEMENT_TYPES = [
  'sale',
  'refund',
  'release',
  'withdrawal',
  'withdrawal_returned',
] as const;

/**
 * A seller's money, derived from the double-entry ledger.
 *
 * - `pending`: earned on paid sales, not released yet.
 * - `available`: released some days after the delivery; can be withdrawn.
 */
export const WalletMovementSchema = z.object({
  id: z.string(),
  type: z.enum(WALLET_MOVEMENT_TYPES),
  /** Null for withdrawals. */
  orderId: z.string().nullable(),
  /** The product, or the bank account of a withdrawal. */
  description: z.string(),
  /** Only for a sale or its refund: what the net amount is made of, signed. */
  breakdown: z
    .object({
      /** What the buyer paid for the items, negative on a refund. */
      gross: MoneySchema,
      /** The marketplace's fee: negative, or positive when a refund gives it back. */
      fee: MoneySchema,
      /** Shipping the seller pays because it is free for the buyer; same signs as the fee. */
      shipping: MoneySchema,
    })
    .nullable(),
  /** The change in `pending` (sale, refund) or in `available` (the others). */
  net: MoneySchema,
  at: z.string(),
});
export type WalletMovementDto = z.infer<typeof WalletMovementSchema>;

/** Simulated banks: invented names, never real ones. */
export const BANKS = [
  'Banco Cordillera',
  'Banco Páramo',
  'Banco Sabana',
  'Cooperativa Guayacán',
  'Billetera Colibrí',
] as const;

export const BankAccountInputSchema = z.object({
  bank: z.enum(BANKS),
  type: z.enum(['savings', 'checking']),
  number: z
    .string()
    .transform((value) => value.replace(/[\s-]+/g, ''))
    .pipe(z.string().regex(/^\d{8,16}$/, 'Enter an 8 to 16 digit account number')),
  holderName: z.string().trim().min(3).max(80),
  documentNumber: z
    .string()
    .transform((value) => value.replace(/[\s.]+/g, ''))
    .pipe(z.string().regex(/^\d{5,12}$/, 'Enter a 5 to 12 digit document number')),
});
export type BankAccountInput = z.infer<typeof BankAccountInputSchema>;

/** The account as its owner sees it: the number never leaves the API in full. */
export const BankAccountSchema = z.object({
  bank: z.string(),
  type: z.enum(['savings', 'checking']),
  lastFour: z.string(),
  holderName: z.string(),
});
export type BankAccountDto = z.infer<typeof BankAccountSchema>;

export const WithdrawSchema = z.object({
  /** Integer minor units of the site currency. */
  amount: z.string().regex(/^[1-9]\d{0,14}$/, 'Use a positive integer number of minor units'),
});
export type WithdrawInput = z.infer<typeof WithdrawSchema>;

export const WithdrawalSchema = z.object({
  id: z.string(),
  amount: MoneySchema,
  /** `rejected`: the bank refused it and the money is available again. */
  status: z.enum(['processing', 'paid', 'rejected']),
  bank: z.string(),
  lastFour: z.string(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type WithdrawalDto = z.infer<typeof WithdrawalSchema>;

export const WalletSchema = z.object({
  pending: MoneySchema,
  available: MoneySchema,
  /** Days between a delivery and the release of its money. */
  releaseDays: z.number().int(),
  /** Delivered sales about to be released, soonest first. */
  upcoming: z.array(
    z.object({
      orderId: z.string(),
      description: z.string(),
      amount: MoneySchema,
      releaseAt: z.string(),
    }),
  ),
  bankAccount: BankAccountSchema.nullable(),
  /** Latest ones first. */
  withdrawals: z.array(WithdrawalSchema),
  movements: z.array(WalletMovementSchema),
});
export type WalletDto = z.infer<typeof WalletSchema>;
