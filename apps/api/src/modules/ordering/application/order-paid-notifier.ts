import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import {
  ORDER_PAID,
  type OrderPaidPayload,
  PURCHASE_PAID,
  type PurchasePaidPayload,
} from './ordering-events.js';

/**
 * Emails after a payment: one receipt to the buyer per purchase, and one "¡Vendiste!" to the
 * seller per order. Runs asynchronously through the outbox + event bus, so a slow or failing
 * inbox never blocks or undoes the payment.
 */
@Injectable()
export class OrderPaidNotifier implements OnModuleInit {
  static readonly SELLER_HANDLER = 'ordering.order_paid_emails';
  static readonly BUYER_HANDLER = 'ordering.purchase_paid_email';

  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);

    this.bus.subscribe<OrderPaidPayload>(
      ORDER_PAID,
      OrderPaidNotifier.SELLER_HANDLER,
      async (event) => {
        const { orderId, buyerId, sellerId, title, quantity, total } = event.payload;
        const [buyer, seller] = await Promise.all([
          this.identity.contact(buyerId),
          this.identity.contact(sellerId),
        ]);
        if (!seller) return;
        await this.mailer.send({
          to: seller.email,
          ...emails.youSold({
            name: seller.name,
            title,
            quantity,
            amount: this.format(total),
            buyerNickname: buyer?.nickname,
            orderId,
          }),
        });
      },
    );

    this.bus.subscribe<PurchasePaidPayload>(
      PURCHASE_PAID,
      OrderPaidNotifier.BUYER_HANDLER,
      async (event) => {
        const { purchaseId, buyerId, total, items } = event.payload;
        const [buyer, sellers] = await Promise.all([
          this.identity.contact(buyerId),
          this.identity.publicProfiles(items.map((item) => item.sellerId)),
        ]);
        if (!buyer) return;
        await this.mailer.send({
          to: buyer.email,
          ...emails.purchaseConfirmed({
            name: buyer.name,
            items: items.map((item) => ({
              title: item.title,
              quantity: item.quantity,
              sellerNickname: sellers.get(item.sellerId)?.nickname,
            })),
            amount: this.format(total),
            purchaseId,
          }),
        });
      },
    );
  }

  private format(total: { amount: string; currency: string }): string {
    return isCurrencyCode(total.currency)
      ? Money.of(BigInt(total.amount), total.currency).format(this.env.SITE_LOCALE, {
          hideZeroFraction: true,
        })
      : `${total.amount} ${total.currency}`;
  }
}
