import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Money, isCurrencyCode } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import { ORDER_PAID, type OrderPaidPayload } from './checkout.service.js';

/**
 * Emails the buyer and the seller when an order is paid. Runs asynchronously through the
 * outbox + event bus, so a slow or failing inbox never blocks or undoes the payment.
 */
@Injectable()
export class OrderPaidNotifier implements OnModuleInit {
  static readonly NAME = 'ordering.order_paid_emails';

  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);
    this.bus.subscribe<OrderPaidPayload>(ORDER_PAID, OrderPaidNotifier.NAME, async (event) => {
      const { orderId, buyerId, sellerId, title, quantity, total } = event.payload;
      const [buyer, seller] = await Promise.all([
        this.identity.contact(buyerId),
        this.identity.contact(sellerId),
      ]);
      const amount = isCurrencyCode(total.currency)
        ? Money.of(BigInt(total.amount), total.currency).format(this.env.SITE_LOCALE, {
            hideZeroFraction: true,
          })
        : `${total.amount} ${total.currency}`;

      if (buyer) {
        await this.mailer.send({
          to: buyer.email,
          ...emails.purchaseConfirmed({
            name: buyer.name,
            title,
            quantity,
            amount,
            sellerNickname: seller?.nickname,
            orderId,
          }),
        });
      }
      if (seller) {
        await this.mailer.send({
          to: seller.email,
          ...emails.youSold({
            name: seller.name,
            title,
            quantity,
            amount,
            buyerNickname: buyer?.nickname,
            orderId,
          }),
        });
      }
    });
  }
}
