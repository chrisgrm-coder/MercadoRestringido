import { Inject, Injectable } from '@nestjs/common';
import type { WalletDto, WalletMovementDto } from '@mr/contracts';
import { type CurrencyCode, isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { owedFrom, PLATFORM_FEES, sellerAvailable, sellerPending } from '../domain/ledger.js';

const MOVEMENTS = 50;

/** A seller's balances and latest movements, all derived from the ledger. */
@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async wallet(sellerId: string): Promise<WalletDto> {
    const currency: CurrencyCode = this.env.SITE_CURRENCY;
    const pendingAccount = sellerPending(sellerId);
    const availableAccount = sellerAvailable(sellerId);
    const sums = await this.prisma.client.ledgerEntry.groupBy({
      by: ['account'],
      where: { account: { in: [pendingAccount, availableAccount] }, currency },
      _sum: { amountMinor: true },
    });
    const balance = (account: string) =>
      Money.of(
        owedFrom(sums.find((s) => s.account === account)?._sum.amountMinor ?? 0n),
        currency,
      ).toJSON();

    const transactions = await this.prisma.client.ledgerTransaction.findMany({
      where: { entries: { some: { account: pendingAccount } } },
      include: { entries: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MOVEMENTS,
    });
    const movements = transactions.map((t): WalletMovementDto => {
      if (!isCurrencyCode(t.currency)) throw new Error(`Unsupported currency ${t.currency}`);
      const amountOn = (account: string) =>
        t.entries.filter((e) => e.account === account).reduce((s, e) => s + e.amountMinor, 0n);
      const net = owedFrom(amountOn(pendingAccount));
      // Seen from the seller: the fee is taken (negative) on a sale, given back on a refund.
      const fee = amountOn(PLATFORM_FEES);
      return {
        id: t.id,
        type: t.type === 'refund' ? 'refund' : 'sale',
        orderId: t.reference,
        description: t.description,
        gross: Money.of(net - fee, t.currency).toJSON(),
        fee: Money.of(fee, t.currency).toJSON(),
        net: Money.of(net, t.currency).toJSON(),
        at: t.createdAt.toISOString(),
      };
    });
    return { pending: balance(pendingAccount), available: balance(availableAccount), movements };
  }
}
