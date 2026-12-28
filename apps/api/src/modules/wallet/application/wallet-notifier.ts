import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import { WITHDRAWAL_RESOLVED, type WithdrawalResolvedPayload } from './wallet-events.js';

/** Tells the seller that their withdrawal arrived, or that the bank sent it back. */
@Injectable()
export class WithdrawalNotifier implements OnModuleInit {
  static readonly HANDLER = 'wallet.withdrawal_resolved_email';

  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);
    this.bus.subscribe<WithdrawalResolvedPayload>(
      WITHDRAWAL_RESOLVED,
      WithdrawalNotifier.HANDLER,
      async ({ payload }) => {
        const seller = await this.identity.contact(payload.sellerId);
        if (!seller) return;
        const { amount, currency } = payload.amount;
        if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
        const template =
          payload.status === 'paid' ? emails.withdrawalPaid : emails.withdrawalRejected;
        await this.mailer.send({
          to: seller.email,
          ...template({
            name: seller.name,
            amount: Money.of(BigInt(amount), currency).format(this.env.SITE_LOCALE, {
              hideZeroFraction: true,
            }),
            bank: payload.bank,
            lastFour: payload.lastFour,
            url: `${this.env.WEB_URL}/account/wallet`,
          }),
        });
      },
    );
  }
}
