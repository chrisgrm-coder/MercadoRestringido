import { z } from 'zod';
import { MoneySchema } from './common.js';

const title = z.string();
/** Lines of a purchase or package: the web says "<title> y N más" when there are several. */
const count = z.number().int().min(1);
const bankAccount = { amount: MoneySchema, bank: z.string(), lastFour: z.string() };

/**
 * What each notification carries. The API stores the type and these params; the web turns
 * them into text in the shopper's language, so adding a language needs no API change.
 */
export const NotificationContentSchema = z.discriminatedUnion('type', [
  // To the buyer.
  z.object({
    type: z.literal('purchase_paid'),
    params: z.object({ title, count, total: MoneySchema }),
  }),
  z.object({ type: z.literal('payment_rejected'), params: z.object({}) }),
  z.object({
    type: z.literal('package_shipped'),
    params: z.object({ title, count, estimatedDelivery: z.string() }),
  }),
  z.object({ type: z.literal('package_delivered'), params: z.object({ title, count }) }),
  z.object({
    type: z.literal('purchase_cancelled'),
    params: z.object({ title, by: z.enum(['seller', 'system']) }),
  }),
  z.object({
    type: z.literal('order_refunded'),
    params: z.object({ title, amount: MoneySchema }),
  }),
  z.object({ type: z.literal('question_answered'), params: z.object({ listingTitle: title }) }),
  // To either side.
  z.object({
    type: z.literal('message_received'),
    params: z.object({ title, count, from: z.enum(['buyer', 'seller']) }),
  }),
  // To the seller.
  z.object({
    type: z.literal('sale_new'),
    params: z.object({ title, quantity: count, total: MoneySchema }),
  }),
  z.object({
    type: z.literal('sale_cancelled'),
    params: z.object({ title, quantity: count, by: z.enum(['buyer', 'system']) }),
  }),
  z.object({ type: z.literal('question_asked'), params: z.object({ listingTitle: title }) }),
  z.object({
    type: z.literal('money_released'),
    params: z.object({ title, amount: MoneySchema }),
  }),
  z.object({ type: z.literal('withdrawal_paid'), params: z.object(bankAccount) }),
  z.object({ type: z.literal('withdrawal_rejected'), params: z.object(bankAccount) }),
]);
export type NotificationContent = z.infer<typeof NotificationContentSchema>;
export type NotificationType = NotificationContent['type'];

export const NOTIFICATION_TYPES = NotificationContentSchema.options.map(
  (option) => option.shape.type.value,
) as readonly NotificationType[];

export const NotificationSchema = z.intersection(
  NotificationContentSchema,
  z.object({
    id: z.string(),
    /** Site path to open, e.g. /account/sales/<orderId>. */
    link: z.string(),
    createdAt: z.string(),
    readAt: z.string().nullable(),
  }),
);
export type NotificationDto = z.infer<typeof NotificationSchema>;

export const NotificationsQuerySchema = z.object({
  /** The id of the last notification of the previous page. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type NotificationsQuery = z.infer<typeof NotificationsQuerySchema>;

export const NotificationsSchema = z.object({
  items: z.array(NotificationSchema),
  nextCursor: z.string().nullable(),
  unread: z.number().int(),
});
export type NotificationsDto = z.infer<typeof NotificationsSchema>;

export const UnreadNotificationsSchema = z.object({ unread: z.number().int() });
export type UnreadNotificationsDto = z.infer<typeof UnreadNotificationsSchema>;

export const MarkNotificationsReadSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(100),
});
export type MarkNotificationsReadInput = z.infer<typeof MarkNotificationsReadSchema>;
