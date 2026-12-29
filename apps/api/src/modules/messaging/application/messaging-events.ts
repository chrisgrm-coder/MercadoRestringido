/** A buyer or a seller wrote to the other side of a pack. */
export const MESSAGE_SENT = 'messaging.message_sent';

export interface MessageSentPayload {
  messageId: string;
  packId: string;
  senderId: string;
  recipientId: string;
  /** The side that wrote it. */
  from: 'buyer' | 'seller';
  /** The pack's first product, and how many it has. */
  title: string;
  count: number;
  /** The pack's first order: where its detail pages live. */
  orderId: string;
  /** As stored: contact details already masked. */
  text: string;
}
