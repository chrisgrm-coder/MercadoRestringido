import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { BankAccountDto, BankAccountInput, WithdrawalDto } from '@mr/contracts';
import type { BankAccount, Withdrawal } from '@mr/db';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PgBossService } from '../../../shared/jobs/pg-boss.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { PayoutService } from '../../payments/index.js';
import { sellerAvailable, withdrawalLines, withdrawalReturnedLines } from '../domain/ledger.js';
import { LedgerService } from './ledger.service.js';
import { WITHDRAWAL_RESOLVED, type WithdrawalResolvedPayload } from './wallet-events.js';

const WITHDRAWAL_QUEUE = 'wallet.finish-withdrawals';
const BATCH = 50;

/**
 * Sends a seller's available money to their bank account.
 *
 * 1. One transaction, one at a time per seller, checks the balance, takes the money out of it
 *    and records the withdrawal as `processing`: the same money can never be withdrawn twice.
 * 2. The PSP pays, outside any transaction, once per withdrawal whatever is retried.
 * 3. `paid` ends it; `rejected` puts the money back. If the PSP does not answer, a sweep every
 *    minute asks again.
 */
@Injectable()
export class WithdrawalService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WithdrawalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly ledger: LedgerService,
    private readonly payouts: PayoutService,
    private readonly outbox: OutboxService,
    private readonly pgBoss: PgBossService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.RUN_WORKERS) return;
    const { boss } = this.pgBoss;
    await boss.createQueue(WITHDRAWAL_QUEUE);
    await boss.schedule(WITHDRAWAL_QUEUE, '* * * * *');
    await boss.work(WITHDRAWAL_QUEUE, async () => {
      await this.finishPending();
    });
  }

  async saveBankAccount(userId: string, input: BankAccountInput): Promise<BankAccountDto> {
    const data = { ...input, updatedAt: this.clock.now() };
    const row = await this.prisma.client.bankAccount.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return toBankAccountDto(row);
  }

  async withdraw(
    sellerId: string,
    amountMinor: string,
    idempotencyKey: string,
  ): Promise<WithdrawalDto> {
    const currency = this.env.SITE_CURRENCY;
    const amount = Money.of(BigInt(amountMinor), currency);
    const id = await this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`wallet:${sellerId}`}, 0))`;
      const previous = await tx.withdrawal.findUnique({
        where: { sellerId_idempotencyKey: { sellerId, idempotencyKey } },
      });
      if (previous) {
        if (previous.amountMinor === amount.amount) return previous.id;
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'idempotency_key_reused',
          'This Idempotency-Key was already used for another withdrawal.',
        );
      }
      const account = await tx.bankAccount.findUnique({ where: { userId: sellerId } });
      if (!account) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'bank_account_required',
          'Save a bank account before withdrawing.',
        );
      }
      const available = await this.ledger.balance(tx, sellerAvailable(sellerId), currency);
      if (amount.amount > available) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'insufficient_funds',
          'The amount is higher than the available balance.',
        );
      }
      const withdrawal = await tx.withdrawal.create({
        data: {
          sellerId,
          amountMinor: amount.amount,
          currency,
          status: 'processing',
          idempotencyKey,
          bank: account.bank,
          accountType: account.type,
          accountNumber: account.number,
          holderName: account.holderName,
          documentNumber: account.documentNumber,
          createdAt: this.clock.now(),
        },
      });
      await this.ledger.post(tx, {
        type: 'withdrawal',
        reference: withdrawal.id,
        description: accountLabel(withdrawal),
        lines: withdrawalLines(sellerId, amount),
      });
      return withdrawal.id;
    });

    try {
      await this.finish(id);
    } catch (error) {
      // The money is already set aside; the sweep sends it as soon as the PSP answers.
      this.logger.warn(`Withdrawal ${id} postponed: ${String(error)}`);
    }
    return toWithdrawalDto(
      await this.prisma.client.withdrawal.findUniqueOrThrow({ where: { id } }),
    );
  }

  /** Sends the withdrawals that are still waiting for the PSP. */
  async finishPending(): Promise<number> {
    const pending = await this.prisma.client.withdrawal.findMany({
      where: { status: 'processing' },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    let finished = 0;
    for (const { id } of pending) {
      try {
        await this.finish(id);
        finished++;
      } catch (error) {
        this.logger.warn(`Withdrawal ${id} still pending: ${String(error)}`);
      }
    }
    return finished;
  }

  private async finish(id: string): Promise<void> {
    const row = await this.prisma.client.withdrawal.findUniqueOrThrow({ where: { id } });
    if (row.status !== 'processing') return;
    if (!isCurrencyCode(row.currency)) throw new Error(`Unsupported currency ${row.currency}`);
    const amount = Money.of(row.amountMinor, row.currency);
    const result = await this.payouts.send({
      amount,
      externalReference: row.id,
      account: {
        bank: row.bank,
        type: row.accountType,
        number: row.accountNumber,
        holderName: row.holderName,
        documentNumber: row.documentNumber,
      },
      idempotencyKey: `withdrawal-${row.id}`,
    });

    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.withdrawal.updateMany({
        where: { id, status: 'processing' },
        data: {
          status: result.status,
          statusDetail: result.statusDetail,
          pspPayoutId: result.pspPayoutId,
          resolvedAt: this.clock.now(),
        },
      });
      if (count === 0) return; // a concurrent call finished first
      if (result.status === 'rejected') {
        await this.ledger.post(tx, {
          type: 'withdrawal_returned',
          reference: id,
          description: accountLabel(row),
          lines: withdrawalReturnedLines(row.sellerId, amount),
        });
      }
      await this.outbox.append<WithdrawalResolvedPayload>(tx, {
        type: WITHDRAWAL_RESOLVED,
        aggregate: `withdrawal:${id}`,
        payload: {
          withdrawalId: id,
          sellerId: row.sellerId,
          status: result.status,
          amount: { amount: amount.amount.toString(), currency: row.currency },
          bank: row.bank,
          lastFour: lastFour(row.accountNumber),
        },
      });
    });
  }
}

const lastFour = (number: string) => number.slice(-4);
const accountLabel = (row: Withdrawal) => `${row.bank} ••${lastFour(row.accountNumber)}`;

export function toBankAccountDto(row: BankAccount): BankAccountDto {
  return {
    bank: row.bank,
    type: row.type as BankAccountDto['type'],
    lastFour: lastFour(row.number),
    holderName: row.holderName,
  };
}

export function toWithdrawalDto(row: Withdrawal): WithdrawalDto {
  if (!isCurrencyCode(row.currency)) throw new Error(`Unsupported currency ${row.currency}`);
  return {
    id: row.id,
    amount: Money.of(row.amountMinor, row.currency).toJSON(),
    status: row.status as WithdrawalDto['status'],
    bank: row.bank,
    lastFour: lastFour(row.accountNumber),
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}
