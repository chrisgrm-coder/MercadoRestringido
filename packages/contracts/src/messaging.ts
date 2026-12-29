import { z } from 'zod';

export const MAX_MESSAGE_LENGTH = 1000;

export const SendMessageSchema = z.object({
  text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  /** Written by the user asking. */
  mine: z.boolean(),
  text: z.string(),
  /** Contact details were replaced with ***. */
  masked: z.boolean(),
  createdAt: z.string(),
  /** When the other side read it. */
  readAt: z.string().nullable(),
});
export type MessageDto = z.infer<typeof MessageSchema>;

/** The buyer and the seller of a pack talking after the sale; oldest message first. */
export const ConversationSchema = z.object({
  packId: z.string(),
  messages: z.array(MessageSchema),
});
export type ConversationDto = z.infer<typeof ConversationSchema>;
