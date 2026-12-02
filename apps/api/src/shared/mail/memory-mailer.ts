import { Injectable } from '@nestjs/common';
import { type MailMessage, Mailer } from './mailer.js';

/** Keeps sent emails in memory. Used by tests (MAIL_TRANSPORT=memory). */
@Injectable()
export class MemoryMailer extends Mailer {
  readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}
