import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DomainEvent } from './domain-event.js';
import { EventBus } from './event-bus.service.js';

const POLL_INTERVAL_MS = 500;
const BATCH_SIZE = 100;

interface OutboxRow {
  id: string;
  type: string;
  aggregate: string | null;
  payload: unknown;
  occurred_at: Date;
}

/**
 * Moves committed outbox rows to the event bus. `FOR UPDATE SKIP LOCKED` lets several
 * relays run concurrently without publishing the same row twice in parallel. If the process
 * dies after publishing but before marking the row, the event is published again later:
 * delivery is at-least-once, and handlers are idempotent (see EventBus).
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: EventBus,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.RUN_WORKERS) return;
    this.timer = setInterval(() => void this.tick(), POLL_INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /** Publishes one batch; returns how many events were relayed. Public for tests. */
  async relayBatch(): Promise<number> {
    await this.bus.ready;
    return this.prisma.client.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<OutboxRow[]>`
        SELECT id, type, aggregate, payload, occurred_at
        FROM platform.outbox_events
        WHERE published_at IS NULL
        ORDER BY occurred_at
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED`;
      for (const row of rows) {
        const event: DomainEvent = {
          id: row.id,
          type: row.type,
          aggregate: row.aggregate,
          payload: row.payload,
          occurredAt: row.occurred_at.toISOString(),
        };
        await this.bus.publish(event);
      }
      if (rows.length > 0) {
        await tx.outboxEvent.updateMany({
          where: { id: { in: rows.map((r) => r.id) } },
          data: { publishedAt: new Date(), attempts: { increment: 1 } },
        });
      }
      return rows.length;
    });
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while ((await this.relayBatch()) === BATCH_SIZE) {
        // keep draining while there is a backlog
      }
    } catch (error) {
      this.logger.error(`Outbox relay failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
