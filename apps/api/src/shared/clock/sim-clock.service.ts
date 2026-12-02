import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { OutboxService } from '../events/outbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Clock } from './clock.js';

const SINGLETON_ID = 1;
const REFRESH_INTERVAL_MS = 5_000;

export const CLOCK_ADVANCED = 'platform.clock_advanced';
export interface ClockAdvancedPayload {
  previousOffsetMs: number;
  offsetMs: number;
}

/**
 * Simulated clock: `now() = real time + offset`. The offset lives in `platform.sim_clock`
 * so every process (API, workers) agrees on the simulated time. Admins can move it
 * forward to trigger time-based rules without waiting days.
 */
@Injectable()
export class SimClockService extends Clock implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SimClockService.name);
  private offsetMs = 0;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => {
      this.refresh().catch((error: unknown) =>
        this.logger.warn(`Clock refresh failed: ${String(error)}`),
      );
    }, REFRESH_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  getOffsetMs(): number {
    return this.offsetMs;
  }

  /** Moves the simulated clock by `deltaMs` (or resets it) and emits `platform.clock_advanced`. */
  async advance(deltaMs: number | 'reset'): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.simClock.upsert({
        where: { id: SINGLETON_ID },
        create: { id: SINGLETON_ID },
        update: {},
      });
      const previous = Number(current.offsetMs);
      const next = deltaMs === 'reset' ? 0 : previous + deltaMs;
      await tx.simClock.update({ where: { id: SINGLETON_ID }, data: { offsetMs: BigInt(next) } });
      await this.outbox.append<ClockAdvancedPayload>(tx, {
        type: CLOCK_ADVANCED,
        aggregate: 'sim_clock:1',
        payload: { previousOffsetMs: previous, offsetMs: next },
      });
      this.offsetMs = next;
    });
  }

  private async refresh(): Promise<void> {
    const row = await this.prisma.client.simClock.findUnique({ where: { id: SINGLETON_ID } });
    this.offsetMs = row ? Number(row.offsetMs) : 0;
  }
}
