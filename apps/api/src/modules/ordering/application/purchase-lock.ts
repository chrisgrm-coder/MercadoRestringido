import type { Tx } from '../../../shared/events/domain-event.js';

export interface LockedPurchase {
  id: string;
  buyerId: string;
  status: string;
  source: string;
  totalMinor: bigint;
  currency: string;
  expiresAt: Date;
  maxInstallments: number;
  /** Database time (not simulated) when a charge started; see {@link lockPurchase}. */
  chargingSince: Date | null;
  /** Database time at the lock, to judge `chargingSince` against. */
  dbNow: Date;
}

/** Lock in the order: rows that reserve stock are always taken in this order. */
export function lineKey(line: { listingId: string; variationId: string | null }): string {
  return `${line.listingId}:${line.variationId ?? ''}`;
}

/**
 * Row lock on a purchase of this buyer for the rest of the transaction, or null.
 *
 * `charging_since` and `dbNow` are real database time, not the simulated clock: the
 * "one charge at a time" guard must not see a charge as abandoned because someone moved the
 * simulated clock forward while it was running.
 */
export async function lockPurchase(
  tx: Tx,
  purchaseId: string,
  buyerId: string,
): Promise<LockedPurchase | null> {
  const rows = await tx.$queryRaw<LockedPurchase[]>`
    SELECT id, buyer_id AS "buyerId", status, source, total_minor AS "totalMinor", currency,
           expires_at AS "expiresAt", max_installments AS "maxInstallments",
           charging_since AS "chargingSince",
           date_trunc('milliseconds', clock_timestamp()) AS "dbNow"
      FROM ordering.purchases
     WHERE id = ${purchaseId}::uuid AND buyer_id = ${buyerId}
       FOR UPDATE`;
  return rows[0] ?? null;
}
