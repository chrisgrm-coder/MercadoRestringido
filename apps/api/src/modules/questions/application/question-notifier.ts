import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { emailTemplates } from '../../../shared/i18n/emails.js';
import { Mailer } from '../../../shared/mail/mailer.js';
import { IdentityReader } from '../../identity/index.js';
import {
  QUESTION_ANSWERED,
  QUESTION_ASKED,
  type QuestionAnsweredPayload,
  type QuestionAskedPayload,
} from './question.service.js';

/** Emails the seller about a new question and the buyer about the answer. */
@Injectable()
export class QuestionNotifier implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly mailer: Mailer,
    private readonly identity: IdentityReader,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const emails = emailTemplates(this.env.SITE_LOCALE);

    this.bus.subscribe<QuestionAskedPayload>(
      QUESTION_ASKED,
      'questions.question_asked_email',
      async ({ payload }) => {
        const seller = await this.identity.contact(payload.sellerId);
        if (!seller) return;
        await this.mailer.send({
          to: seller.email,
          ...emails.questionReceived({
            name: seller.name,
            listingTitle: payload.listingTitle,
            question: payload.text,
            url: new URL('/account/questions', this.env.WEB_URL).toString(),
          }),
        });
      },
    );

    this.bus.subscribe<QuestionAnsweredPayload>(
      QUESTION_ANSWERED,
      'questions.question_answered_email',
      async ({ payload }) => {
        const asker = await this.identity.contact(payload.askerId);
        if (!asker) return;
        await this.mailer.send({
          to: asker.email,
          ...emails.questionAnswered({
            name: asker.name,
            listingTitle: payload.listingTitle,
            question: payload.text,
            answer: payload.answer,
            url: new URL(`/listing/${payload.listingId}#questions`, this.env.WEB_URL).toString(),
          }),
        });
      },
    );
  }
}
