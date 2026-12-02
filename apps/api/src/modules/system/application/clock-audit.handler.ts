import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  CLOCK_ADVANCED,
  type ClockAdvancedPayload,
} from '../../../shared/clock/sim-clock.service.js';
import type { DomainEvent } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';

/**
 * Reference event handler: logs every simulated-clock change. It shows the full path
 * state change + outbox row (one transaction) -> relay -> pg-boss -> idempotent handler.
 */
@Injectable()
export class ClockAuditHandler implements OnModuleInit {
  static readonly NAME = 'system.clock_audit';
  private readonly logger = new Logger(ClockAuditHandler.name);
  /** Last handled event, exposed for integration tests. */
  lastHandled: DomainEvent<ClockAdvancedPayload> | undefined;

  constructor(private readonly bus: EventBus) {}

  onModuleInit(): void {
    this.bus.subscribe<ClockAdvancedPayload>(
      CLOCK_ADVANCED,
      ClockAuditHandler.NAME,
      async (event) => {
        this.lastHandled = event;
        const { previousOffsetMs, offsetMs } = event.payload;
        this.logger.log(`Simulated clock moved: offset ${previousOffsetMs} ms -> ${offsetMs} ms`);
      },
    );
  }
}
