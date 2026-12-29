import { Injectable } from '@nestjs/common';
import type { WalletMovementDto } from '@mr/contracts';
import type { Tx } from '../../../shared/events/domain-event.js';
import { Clock } from '../../../shared/clock/clock.js';
import { assertBalanced, type LedgerLine, owedFrom } from '../domain/ledger.js';

export interface PostTransaction {
  type: WalletMovementDto['type'];
  /** What caused it (the order or withdrawal id). One transaction per type and reference. */
  reference: string;
  description: string;
  lines: LedgerLine[];
}

/**
 * Writes balanced transactions to the append-only ledger. Balance is checked here and again by
 * the database when the transaction commits (a deferred constraint trigger).
 */
@Injectable()
export class LedgerService {
  constructor(private readonly clock: Clock) {}

  /** Returns false when this transaction was already posted (a redelivered event). */
  async post(tx: Tx, input: PostTransaction): Promise<boolean> {
    const lines = assertBalanced(input.lines);
    const existing = await tx.ledgerTransaction.findUnique({
      where: { type_reference: { type: input.type, reference: input.reference } },
      select: { id: true },
    });
    if (existing) return false;
    const now = this.clock.now();
    const currency = lines[0]!.amount.currency;
    await tx.ledgerTransaction.create({
      data: {
        type: input.type,
        reference: input.reference,
        description: input.description,
        currency,
        createdAt: now,
        entries: {
          create: lines.map((line) => ({
            account: line.account,
            amountMinor: line.amount.amount,
            currency,
            createdAt: now,
          })),
        },
      },
    });
    return true;
  }

  /** What is owed to a seller on one of their accounts, in minor units. */
  async balance(tx: Tx, account: string, currency: string): Promise<bigint> {
    const { _sum } = await tx.ledgerEntry.aggregate({
      where: { account, currency },
      _sum: { amountMinor: true },
    });
    return owedFrom(_sum.amountMinor ?? 0n);
  }
}
