import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@mr/db';
import { ENV, type Env } from '../../config/env.js';
import { PgBossService } from '../jobs/pg-boss.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DomainEvent, EventHandler } from './domain-event.js';

const WORK_BATCH_SIZE = 20;

interface Registration {
  eventType: string;
  handlerName: string;
  handler: EventHandler;
}

/**
 * Durable, at-least-once event delivery on top of pg-boss pub/sub.
 *
 * - Modules call `subscribe()` in `onModuleInit`; every handler gets its own queue, so a
 *   failing handler retries alone without blocking or re-running the others.
 * - Each delivery runs in a transaction that first records (handler, eventId) in
 *   `platform.processed_events`; a duplicate delivery is detected and skipped, which makes
 *   handlers effectively exactly-once for their database effects.
 */
@Injectable()
export class EventBus implements OnApplicationBootstrap {
  private readonly logger = new Logger(EventBus.name);
  private readonly registrations: Registration[] = [];
  private markReady!: () => void;
  /** Resolves once every subscription exists, so nothing is published into the void. */
  readonly ready = new Promise<void>((resolve) => (this.markReady = resolve));

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  subscribe<P>(eventType: string, handlerName: string, handler: EventHandler<P>): void {
    if (!/^[\w.-]+$/.test(handlerName)) throw new Error(`Invalid handler name "${handlerName}"`);
    this.registrations.push({ eventType, handlerName, handler: handler as EventHandler });
  }

  /** Called by the outbox relay. Fans the event out to every subscribed handler queue. */
  async publish(event: DomainEvent): Promise<void> {
    await this.pgBoss.boss.publish(event.type, event);
  }

  async onApplicationBootstrap(): Promise<void> {
    const { boss } = this.pgBoss;
    for (const { eventType, handlerName, handler } of this.registrations) {
      const queue = `handler.${handlerName}`;
      await boss.createQueue(queue, { retryLimit: 5, retryDelay: 2, retryBackoff: true });
      await boss.subscribe(eventType, queue);
      if (!this.env.RUN_WORKERS) continue;
      // pg-boss defaults to one job per 2 s poll, which lets a burst of events (every stock
      // movement is one) queue up for minutes. Take batches, and keep fetching while they come
      // back full. Deliveries stay one transaction each; a failed batch is retried and the
      // events already processed are skipped (processed_events).
      await boss.work<DomainEvent>(
        queue,
        { batchSize: WORK_BATCH_SIZE, burstWhenBatchFull: true, pollingIntervalSeconds: 1 },
        async (jobs) => {
          for (const job of jobs) await this.deliver(handlerName, handler, job.data);
        },
      );
      this.logger.log(`Handler "${handlerName}" listening to "${eventType}"`);
    }
    this.markReady();
  }

  private async deliver(
    handlerName: string,
    handler: EventHandler,
    event: DomainEvent,
  ): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      try {
        await tx.processedEvent.create({ data: { handler: handlerName, eventId: event.id } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          this.logger.debug(`Skipping duplicate ${event.type} ${event.id} for ${handlerName}`);
          return;
        }
        throw error;
      }
      await handler(event, tx);
    });
  }
}
