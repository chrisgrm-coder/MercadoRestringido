import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import { SHIPMENT_UPDATED, type ShipmentUpdatedPayload } from './shipping-events.js';

/** Emails the buyer when the package leaves and when it arrives; the steps between are quiet. */
@Injectable()
export class ShipmentNotifier implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);
    this.bus.subscribe<ShipmentUpdatedPayload>(
      SHIPMENT_UPDATED,
      'shipping.shipment_emails',
      async ({ payload }) => {
        if (payload.step !== 'picked_up' && payload.step !== 'delivered') return;
        const buyer = await this.identity.contact(payload.buyerId);
        if (!buyer) return;
        const input = {
          name: buyer.name,
          items: payload.items,
          trackingNumber: payload.trackingNumber,
          url: `${this.env.WEB_URL}/account/purchases/${payload.items[0]!.orderId}`,
        };
        await this.mailer.send({
          to: buyer.email,
          ...(payload.step === 'delivered'
            ? emails.packageDelivered(input)
            : emails.packageShipped({
                ...input,
                estimatedDelivery: new Date(payload.estimatedDelivery),
              })),
        });
      },
    );
  }
}
