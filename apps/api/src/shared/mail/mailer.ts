export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/**
 * Outgoing email port. The only adapter sends via SMTP to the local Mailpit inbox
 * (http://localhost:8025): no real email ever leaves the machine.
 */
export abstract class Mailer {
  abstract send(message: MailMessage): Promise<void>;
}
