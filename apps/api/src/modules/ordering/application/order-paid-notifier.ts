import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Money, isCurrencyCode } from '@mr/money';
import { EventBus } from '../../../shared/events/event-bus.service.js';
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
  ) {}

  onModuleInit(): void {
    this.bus.subscribe<OrderPaidPayload>(ORDER_PAID, OrderPaidNotifier.NAME, async (event) => {
      const { orderId, buyerId, sellerId, title, quantity, total } = event.payload;
      const [buyer, seller] = await Promise.all([
        this.identity.contact(buyerId),
        this.identity.contact(sellerId),
      ]);
      const amount = isCurrencyCode(total.currency)
        ? Money.of(BigInt(total.amount), total.currency).format()
        : `${total.amount} ${total.currency}`;
      const item = `${quantity} × ${escapeHtml(title)}`;

      if (buyer) {
        await this.mailer.send({
          to: buyer.email,
          subject: `Your purchase is confirmed: ${title}`,
          html: `<p>Hi ${escapeHtml(buyer.name)},</p><p>We received your payment of <strong>${amount}</strong> for ${item}.</p><p>Seller: ${escapeHtml(seller?.nickname ?? 'the seller')}. Order <code>${orderId}</code>.</p>`,
          text: `Payment of ${amount} received for ${quantity} x ${title}. Order ${orderId}.`,
        });
      }
      if (seller) {
        await this.mailer.send({
          to: seller.email,
          subject: `You sold ${title}`,
          html: `<p>Hi ${escapeHtml(seller.name)},</p><p>${escapeHtml(buyer?.nickname ?? 'A buyer')} bought ${item} for <strong>${amount}</strong>.</p><p>Order <code>${orderId}</code>.</p>`,
          text: `${buyer?.nickname ?? 'A buyer'} bought ${quantity} x ${title} for ${amount}. Order ${orderId}.`,
        });
      }
    });
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
