import { Inject, Injectable } from '@nestjs/common';
import type { WalletDto, WalletMovementDto } from '@mr/contracts';
import type { LedgerEntry, LedgerTransaction } from '@mr/db';
import { type CurrencyCode, isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  owedFrom,
  PLATFORM_FEES,
  SELLER_SHIPPING_PAYABLE,
  sellerAvailable,
  sellerPending,
} from '../domain/ledger.js';
import { LedgerService } from './ledger.service.js';
import { toBankAccountDto, toWithdrawalDto } from './withdrawal.service.js';

const MOVEMENTS = 50;
const UPCOMING = 20;
const WITHDRAWALS = 5;

/** A seller's balances, releases to come, withdrawals and latest movements. */
@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async wallet(sellerId: string): Promise<WalletDto> {
    const currency: CurrencyCode = this.env.SITE_CURRENCY;
    const pending = sellerPending(sellerId);
    const available = sellerAvailable(sellerId);
    const { client } = this.prisma;
    const balance = async (account: string) =>
      Money.of(await this.ledger.balance(client, account, currency), currency).toJSON();

    const transactions = await client.ledgerTransaction.findMany({
      where: { entries: { some: { account: { in: [pending, available] } } } },
      include: { entries: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MOVEMENTS,
    });
    const account = await client.bankAccount.findUnique({ where: { userId: sellerId } });
    const withdrawals = await client.withdrawal.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
      take: WITHDRAWALS,
    });
    return {
      pending: await balance(pending),
      available: await balance(available),
      releaseDays: this.env.MONEY_RELEASE_DAYS,
      upcoming: await this.upcoming(sellerId),
      bankAccount: account && toBankAccountDto(account),
      withdrawals: withdrawals.map(toWithdrawalDto),
      movements: transactions.map((t) => toMovement(t, pending, available)),
    };
  }

  private async upcoming(sellerId: string): Promise<WalletDto['upcoming']> {
    const releases = await this.prisma.client.moneyRelease.findMany({
      where: { sellerId, releasedAt: null },
      orderBy: { releaseAt: 'asc' },
      take: UPCOMING,
    });
    const sales = await this.prisma.client.ledgerTransaction.findMany({
      where: { type: 'sale', reference: { in: releases.map((r) => r.orderId) } },
      include: { entries: { where: { account: sellerPending(sellerId) } } },
    });
    const byOrder = new Map(sales.map((sale) => [sale.reference, sale]));
    return releases.flatMap(({ orderId, releaseAt }) => {
      const sale = byOrder.get(orderId);
      if (!sale) return [];
      const owed = owedFrom(sale.entries.reduce((sum, entry) => sum + entry.amountMinor, 0n));
      return [
        {
          orderId,
          description: sale.description,
          amount: toMoney(owed, sale.currency),
          releaseAt: releaseAt.toISOString(),
        },
      ];
    });
  }
}

function toMovement(
  t: LedgerTransaction & { entries: LedgerEntry[] },
  pending: string,
  available: string,
): WalletMovementDto {
  const type = t.type as WalletMovementDto['type'];
  const amountOn = (account: string) =>
    t.entries.filter((e) => e.account === account).reduce((sum, e) => sum + e.amountMinor, 0n);
  const ofSale = type === 'sale' || type === 'refund';
  const net = owedFrom(amountOn(ofSale ? pending : available));
  // Seen from the seller: what others keep is negative on a sale and given back on a refund.
  const fee = amountOn(PLATFORM_FEES);
  const shipping = amountOn(SELLER_SHIPPING_PAYABLE);
  return {
    id: t.id,
    type,
    orderId: type === 'withdrawal' || type === 'withdrawal_returned' ? null : t.reference,
    description: t.description,
    breakdown: ofSale
      ? {
          gross: toMoney(net - fee - shipping, t.currency),
          fee: toMoney(fee, t.currency),
          shipping: toMoney(shipping, t.currency),
        }
      : null,
    net: toMoney(net, t.currency),
    at: t.createdAt.toISOString(),
  };
}

function toMoney(minor: bigint, currency: string) {
  if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
  return Money.of(minor, currency).toJSON();
}
