import { Injectable } from '@nestjs/common';
import type { NewDomainEvent, Tx } from './domain-event.js';

/**
 * Transactional outbox writer. Always call it with the transaction that changes the
 * aggregate's state: either both the state change and the event are committed, or neither.
 */
@Injectable()
export class OutboxService {
  async append<P>(tx: Tx, event: NewDomainEvent<P>): Promise<string> {
    const row = await tx.outboxEvent.create({
      data: {
        type: event.type,
        aggregate: event.aggregate ?? null,
        payload: event.payload as object,
      },
      select: { id: true },
    });
    return row.id;
  }
}
