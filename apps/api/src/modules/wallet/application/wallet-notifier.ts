import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import {
  MONEY_RELEASED,
  type MoneyReleasedPayload,
  WITHDRAWAL_RESOLVED,
  type WithdrawalResolvedPayload,
} from './wallet-events.js';

/** E-mails the seller about their money: a sale released, a withdrawal paid or sent back. */
@Injectable()
export class WalletNotifier implements OnModuleInit {
  static readonly HANDLER = 'wallet.withdrawal_resolved_email';
  static readonly RELEASE_HANDLER = 'wallet.money_released_email';

  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);
    const url = `${this.env.WEB_URL}/account/wallet`;
    this.bus.subscribe<WithdrawalResolvedPayload>(
      WITHDRAWAL_RESOLVED,
      WalletNotifier.HANDLER,
      async ({ payload }) => {
        const seller = await this.identity.contact(payload.sellerId);
        if (!seller) return;
        const template =
          payload.status === 'paid' ? emails.withdrawalPaid : emails.withdrawalRejected;
        await this.mailer.send({
          to: seller.email,
          ...template({
            name: seller.name,
            amount: this.format(payload.amount),
            bank: payload.bank,
            lastFour: payload.lastFour,
            url,
          }),
        });
      },
    );
    this.bus.subscribe<MoneyReleasedPayload>(
      MONEY_RELEASED,
      WalletNotifier.RELEASE_HANDLER,
      async ({ payload }) => {
        const seller = await this.identity.contact(payload.sellerId);
        if (!seller) return;
        await this.mailer.send({
          to: seller.email,
          ...emails.moneyReleased({
            name: seller.name,
            amount: this.format(payload.amount),
            description: payload.description,
            url,
          }),
        });
      },
    );
  }

  private format({ amount, currency }: { amount: string; currency: string }): string {
    if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
    return Money.of(BigInt(amount), currency).format(this.env.SITE_LOCALE, {
      hideZeroFraction: true,
    });
  }
}
