import { z } from 'zod';

/** Simulated clock state: `now = real time + offsetMs`. Lets admins fast-forward time. */
export const SimClockSchema = z.object({
  now: z.iso.datetime(),
  realNow: z.iso.datetime(),
  offsetMs: z.number().int(),
});
export type SimClockDto = z.infer<typeof SimClockSchema>;

export const AdvanceClockSchema = z
  .object({
    /** Milliseconds to move the clock forward (or back, if negative). */
    byMs: z.number().int().optional(),
    /** Convenience: hours to advance. */
    byHours: z.number().optional(),
    /** Convenience: days to advance. */
    byDays: z.number().optional(),
    /** Set the offset back to zero. */
    reset: z.boolean().optional(),
  })
  .refine(
    (v) => v.reset || v.byMs !== undefined || v.byHours !== undefined || v.byDays !== undefined,
    {
      message: 'Provide byMs, byHours, byDays or reset',
    },
  );
export type AdvanceClockInput = z.infer<typeof AdvanceClockSchema>;

export const SendTestEmailSchema = z.object({
  to: z.email(),
});
export type SendTestEmailInput = z.infer<typeof SendTestEmailSchema>;
