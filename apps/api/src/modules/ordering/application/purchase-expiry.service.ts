import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import { CLOCK_ADVANCED } from '../../../shared/clock/sim-clock.service.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { PgBossService } from '../../../shared/jobs/pg-boss.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { CatalogReader } from '../../catalog/index.js';
import { CHARGE_LOCK_MS, orderStatusFor } from '../domain/purchase.js';

const SWEEP_QUEUE = 'ordering.expire-purchases';
const BATCH = 50;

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

/**
 * Gives back the stock of purchases nobody paid in time. A placed purchase reserves its stock
 * until `expiresAt` (simulated clock); then it expires and its orders are cancelled.
 *
 * Runs every minute (pg-boss cron) and right after the simulated clock moves forward. Each
 * purchase is expired under a row lock (`FOR UPDATE SKIP LOCKED`), so concurrent sweeps and a
 * payment in progress never collide, and a purchase with a charge in flight is left alone
 * until that charge settles or is abandoned.
 */
@Injectable()
export class PurchaseExpiryService implements OnModuleInit, OnApplicationBootstrap {
  static readonly CLOCK_HANDLER = 'ordering.expire_purchases_on_clock';
  private readonly logger = new Logger(PurchaseExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly catalog: CatalogReader,
    private readonly bus: EventBus,
    private readonly pgBoss: PgBossService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    // The sweep uses its own transactions; the delivery transaction only records the event.
    this.bus.subscribe(CLOCK_ADVANCED, PurchaseExpiryService.CLOCK_HANDLER, async () => {
      await this.expireDue();
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.RUN_WORKERS) return;
    const { boss } = this.pgBoss;
    await boss.createQueue(SWEEP_QUEUE);
    await boss.schedule(SWEEP_QUEUE, '* * * * *');
    await boss.work(SWEEP_QUEUE, async () => {
      const expired = await this.expireDue();
      if (expired > 0) this.logger.log(`Expired ${expired} unpaid purchase(s)`);
    });
  }

  /** Expires every unpaid purchase past its reservation. Returns how many it expired. */
  async expireDue(): Promise<number> {
    let total = 0;
    for (;;) {
      const now = this.clock.now();
      const expired = await this.prisma.client.$transaction(async (tx) => {
        const due = await tx.$queryRaw<LockedPurchase[]>`
          SELECT id, buyer_id AS "buyerId", status, source, total_minor AS "totalMinor",
                 currency, expires_at AS "expiresAt", charging_since AS "chargingSince",
                 date_trunc('milliseconds', clock_timestamp()) AS "dbNow"
            FROM ordering.purchases
           WHERE status IN ('pending_payment', 'payment_rejected')
             AND expires_at <= ${now}
             AND (charging_since IS NULL
                  OR charging_since <= clock_timestamp() - ${CHARGE_LOCK_MS} * INTERVAL '1 millisecond')
           ORDER BY expires_at
           LIMIT ${BATCH}
             FOR UPDATE SKIP LOCKED`;
        for (const purchase of due) await this.expireLocked(tx, purchase.id, 'Reservation expired');
        return due.length;
      });
      total += expired;
      if (expired < BATCH) return total;
    }
  }

  /**
   * Expires a purchase whose row the caller has locked: the stock goes back and its orders are
   * cancelled. Only for unpaid purchases.
   */
  async expireLocked(tx: Tx, purchaseId: string, note: string): Promise<void> {
    const now = this.clock.now();
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { status: 'expired', chargingSince: null },
    });
    const orders = await tx.order.findMany({ where: { purchaseId } });
    // Same order as placing (listing, then variation), so lock waits never form a cycle.
    orders.sort((a, b) => lineKey(a).localeCompare(lineKey(b)));
    for (const order of orders) {
      await this.catalog.releaseStock(tx, order.listingId, order.quantity, order.variationId);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: orderStatusFor('expired'),
          history: { create: { status: orderStatusFor('expired'), note, at: now } },
        },
      });
    }
  }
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
