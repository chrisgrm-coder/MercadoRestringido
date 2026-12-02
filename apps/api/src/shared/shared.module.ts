import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { MemoryMailer } from './mail/memory-mailer.js';
import { Clock } from './clock/clock.js';
import { SimClockService } from './clock/sim-clock.service.js';
import { EventBus } from './events/event-bus.service.js';
import { OutboxRelay } from './events/outbox-relay.service.js';
import { OutboxService } from './events/outbox.service.js';
import { PgBossService } from './jobs/pg-boss.service.js';
import { Mailer } from './mail/mailer.js';
import { SmtpMailer } from './mail/smtp-mailer.js';
import { PrismaService } from './prisma/prisma.service.js';

/**
 * Cross-cutting infrastructure available to every module: database, simulated clock,
 * transactional outbox + event bus, job queue and mailer.
 */
@Global()
@Module({
  providers: [
    PrismaService,
    PgBossService,
    OutboxService,
    EventBus,
    OutboxRelay,
    SimClockService,
    { provide: Clock, useExisting: SimClockService },
    {
      provide: Mailer,
      inject: [ENV],
      useFactory: (env: Env) =>
        env.MAIL_TRANSPORT === 'memory' ? new MemoryMailer() : new SmtpMailer(env),
    },
  ],
  exports: [
    PrismaService,
    PgBossService,
    OutboxService,
    EventBus,
    OutboxRelay,
    SimClockService,
    Clock,
    Mailer,
  ],
})
export class SharedModule {}
