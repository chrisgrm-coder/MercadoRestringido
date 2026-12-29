import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import { MESSAGE_SENT, type MessageSentPayload } from './messaging-events.js';

/** E-mails the other side of the pack each new message, with a link to answer it. */
@Injectable()
export class MessageNotifier implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);
    this.bus.subscribe<MessageSentPayload>(
      MESSAGE_SENT,
      'messaging.message_email',
      async ({ payload }) => {
        const [recipient, profiles] = await Promise.all([
          this.identity.contact(payload.recipientId),
          this.identity.publicProfiles([payload.senderId]),
        ]);
        if (!recipient) return;
        const page = payload.from === 'buyer' ? 'sales' : 'purchases';
        await this.mailer.send({
          to: recipient.email,
          ...emails.messageReceived({
            name: recipient.name,
            senderNickname: profiles.get(payload.senderId)?.nickname ?? null,
            from: payload.from,
            title: payload.title,
            text: payload.text,
            url: `${this.env.WEB_URL}/account/${page}/${payload.orderId}#messages`,
          }),
        });
      },
    );
  }
}
