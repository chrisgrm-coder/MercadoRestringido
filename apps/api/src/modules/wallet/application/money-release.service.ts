import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import { CLOCK_ADVANCED } from '../../../shared/clock/sim-clock.service.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { PgBossService } from '../../../shared/jobs/pg-boss.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { SHIPMENT_UPDATED, type ShipmentUpdatedPayload } from '../../shipping/index.js';
import { owedFrom, releaseLines, sellerPending } from '../domain/ledger.js';
import { LedgerService } from './ledger.service.js';
import { MONEY_RELEASED, type MoneyReleasedPayload } from './wallet-events.js';

const RELEASE_QUEUE = 'wallet.release-money';
const BATCH = 50;
const DAY_MS = 86_400_000;

/**
 * Releases a seller's money `MONEY_RELEASE_DAYS` after the delivery. The delivery only notes
 * when each sale is due; a sweep (every minute, and when the simulated clock moves) books the
 * release with whatever the ledger says that sale still owes the seller.
 */
@Injectable()
export class MoneyReleaseService implements OnModuleInit, OnApplicationBootstrap {
  static readonly DELIVERY_HANDLER = 'wallet.schedule_release';
  static readonly CLOCK_HANDLER = 'wallet.release_money_on_clock';
  private readonly logger = new Logger(MoneyReleaseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly ledger: LedgerService,
    private readonly outbox: OutboxService,
    private readonly bus: EventBus,
    private readonly pgBoss: PgBossService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe<ShipmentUpdatedPayload>(
      SHIPMENT_UPDATED,
      MoneyReleaseService.DELIVERY_HANDLER,
      async ({ payload }) => {
        if (payload.step !== 'delivered') return;
        const releaseAt = new Date(
          new Date(payload.at).getTime() + this.env.MONEY_RELEASE_DAYS * DAY_MS,
        );
        await this.prisma.client.moneyRelease.createMany({
          data: payload.items.map(({ orderId }) => ({
            orderId,
            sellerId: payload.sellerId,
            releaseAt,
          })),
          skipDuplicates: true,
        });
        // After a jump of the clock the delivery may already be old enough.
        await this.releaseDue();
      },
    );
    this.bus.subscribe(CLOCK_ADVANCED, MoneyReleaseService.CLOCK_HANDLER, async () => {
      await this.releaseDue();
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.RUN_WORKERS) return;
    const { boss } = this.pgBoss;
    await boss.createQueue(RELEASE_QUEUE);
    await boss.schedule(RELEASE_QUEUE, '* * * * *');
    await boss.work(RELEASE_QUEUE, async () => {
      const released = await this.releaseDue();
      if (released > 0) this.logger.log(`Released the money of ${released} sale(s)`);
    });
  }

  /** Releases every sale that is due. Returns how many. */
  async releaseDue(): Promise<number> {
    let total = 0;
    for (;;) {
      const now = this.clock.now();
      const released = await this.prisma.client.$transaction(async (tx) => {
        const due = await tx.$queryRaw<{ orderId: string; sellerId: string }[]>`
          SELECT order_id AS "orderId", seller_id AS "sellerId" FROM wallet.releases
           WHERE released_at IS NULL AND release_at <= ${now}
           ORDER BY release_at
           LIMIT ${BATCH}
             FOR UPDATE SKIP LOCKED`;
        let count = 0;
        for (const row of due) {
          if (await this.release(tx, row.orderId, row.sellerId, now)) count++;
        }
        return count;
      });
      total += released;
      if (released < BATCH) return total;
    }
  }

  private async release(tx: Tx, orderId: string, sellerId: string, now: Date): Promise<boolean> {
    const sale = await tx.ledgerTransaction.findUnique({
      where: { type_reference: { type: 'sale', reference: orderId } },
    });
    if (!sale) return false; // its payment is still on the way to the ledger: next sweep
    if (!isCurrencyCode(sale.currency)) throw new Error(`Unsupported currency ${sale.currency}`);
    const { _sum } = await tx.ledgerEntry.aggregate({
      where: { account: sellerPending(sellerId), transaction: { reference: orderId } },
      _sum: { amountMinor: true },
    });
    const owed = owedFrom(_sum.amountMinor ?? 0n);
    if (owed > 0n) {
      await this.ledger.post(tx, {
        type: 'release',
        reference: orderId,
        description: sale.description,
        lines: releaseLines(sellerId, Money.of(owed, sale.currency)),
      });
      await this.outbox.append<MoneyReleasedPayload>(tx, {
        type: MONEY_RELEASED,
        aggregate: orderId,
        payload: {
          orderId,
          sellerId,
          description: sale.description,
          amount: { amount: owed.toString(), currency: sale.currency },
        },
      });
    }
    await tx.moneyRelease.update({ where: { orderId }, data: { releasedAt: now } });
    return true;
  }
}
