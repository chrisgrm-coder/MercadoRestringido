import type { Prisma } from '@mr/db';

/**
 * A fact that happened in a module, e.g. `ordering.order_paid`.
 * Naming: `<module>.<past_tense_fact>`. Payloads are plain JSON (money as MoneyJSON).
 */
export interface DomainEvent<P = unknown> {
  id: string;
  type: string;
  aggregate: string | null;
  payload: P;
  occurredAt: string;
}

/** What a module appends to the outbox; id and timestamp are assigned by the database. */
export interface NewDomainEvent<P> {
  type: string;
  aggregate?: string;
  payload: P;
}

/** Prisma interactive-transaction client, so events commit atomically with state changes. */
export type Tx = Prisma.TransactionClient;

export type EventHandler<P = unknown> = (event: DomainEvent<P>, tx: Tx) => Promise<void>;
