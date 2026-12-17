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
import { PaymentService } from '../../payments/index.js';
import { CHARGE_LOCK_MS, orderStatusFor } from '../domain/purchase.js';
import { lineKey } from './purchase-lock.js';
import { PurchaseSettlementService } from './purchase-settlement.service.js';

const SWEEP_QUEUE = 'ordering.expire-purchases';
const BATCH = 50;

/**
 * Gives back the stock of purchases nobody paid in time. A placed purchase reserves its stock
 * until `expiresAt` (simulated clock); then it expires and its orders are cancelled.
 *
 * Runs every minute (pg-boss cron) and right after the simulated clock moves forward. Each
 * purchase is expired under a row lock (`FOR UPDATE SKIP LOCKED`), so concurrent sweeps and a
 * payment in progress never collide, and a purchase with a charge in flight is left alone
 * until that charge settles or is abandoned.
 *
 * A charge whose answer was lost may have gone through, so its purchase never expires blindly:
 * each sweep first asks the PSP about those charges. While the PSP does not answer, the purchase
 * (and its stock) waits.
 */
@Injectable()
export class PurchaseExpiryService implements OnModuleInit, OnApplicationBootstrap {
  static readonly CLOCK_HANDLER = 'ordering.expire_purchases_on_clock';
  private readonly logger = new Logger(PurchaseExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly catalog: CatalogReader,
    private readonly payments: PaymentService,
    private readonly settlement: PurchaseSettlementService,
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
    await this.recoverLostCharges();
    let total = 0;
    const waiting: string[] = [];
    for (;;) {
      const now = this.clock.now();
      const found = await this.prisma.client.$transaction(async (tx) => {
        const due = await tx.$queryRaw<{ id: string }[]>`
          SELECT id
            FROM ordering.purchases
           WHERE status IN ('pending_payment', 'payment_rejected')
             AND expires_at <= ${now}
             AND id <> ALL(${waiting}::uuid[])
             AND (charging_since IS NULL
                  OR charging_since <= clock_timestamp() - ${CHARGE_LOCK_MS} * INTERVAL '1 millisecond')
           ORDER BY expires_at
           LIMIT ${BATCH}
             FOR UPDATE SKIP LOCKED`;
        for (const { id } of due) {
          if (await this.payments.hasUnanswered(id)) {
            waiting.push(id);
          } else {
            await this.expireLocked(tx, id, 'Reservation expired');
            total++;
          }
        }
        return due.length;
      });
      if (found < BATCH) return total;
    }
  }

  /** Settles the purchases whose payment answer was lost, as the PSP says they ended. */
  private async recoverLostCharges(): Promise<void> {
    for (const { purchaseId, payerId } of await this.payments.unanswered(BATCH)) {
      try {
        const status = await this.settlement.recover(payerId, purchaseId);
        if (status) this.logger.log(`Recovered a lost payment answer: ${purchaseId} ${status}`);
      } catch (error) {
        this.logger.warn(`Could not ask about the payment of ${purchaseId}: ${String(error)}`);
        return; // the PSP is down: try again on the next sweep
      }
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
