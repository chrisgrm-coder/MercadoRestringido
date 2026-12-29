import type { NotificationContent } from '@mr/contracts';
import { type Dictionary, fill, getDictionary } from '@/i18n';
import { formatMoney, formatWeekday } from '@/lib/format';

/** What the bell shows for a notification, in the shopper's language. */
export function notificationText(
  notification: NotificationContent,
  dictionary: Dictionary = getDictionary(),
): { title: string; body: string } {
  const t = dictionary.notifications;
  const what = (title: string, count: number) =>
    count === 1 ? title : fill(count === 2 ? t.moreOne : t.moreOther, { title, count: count - 1 });

  switch (notification.type) {
    case 'purchase_paid': {
      const { title, count, total } = notification.params;
      return text(t.types.purchase_paid, { what: what(title, count), total: formatMoney(total) });
    }
    case 'payment_rejected':
      return text(t.types.payment_rejected, {});
    case 'package_shipped': {
      const { title, count, estimatedDelivery } = notification.params;
      return text(t.types.package_shipped, {
        what: what(title, count),
        day: formatWeekday(estimatedDelivery),
      });
    }
    case 'package_delivered': {
      const { title, count } = notification.params;
      return text(t.types.package_delivered, { what: what(title, count) });
    }
    case 'purchase_cancelled':
      return text(t.types.purchase_cancelled[notification.params.by], notification.params);
    case 'order_refunded':
      return text(t.types.order_refunded, {
        title: notification.params.title,
        amount: formatMoney(notification.params.amount),
      });
    case 'question_answered':
      return text(t.types.question_answered, notification.params);
    case 'message_received': {
      const { title, count, from } = notification.params;
      return text(t.types.message_received[from], { what: what(title, count) });
    }
    case 'sale_new': {
      const { title, quantity, total } = notification.params;
      return text(t.types.sale_new, { title, quantity, total: formatMoney(total) });
    }
    case 'sale_cancelled':
      return text(t.types.sale_cancelled[notification.params.by], notification.params);
    case 'question_asked':
      return text(t.types.question_asked, notification.params);
    case 'money_released':
      return text(t.types.money_released, {
        title: notification.params.title,
        amount: formatMoney(notification.params.amount),
      });
    case 'withdrawal_paid':
    case 'withdrawal_rejected': {
      const { amount, bank, lastFour } = notification.params;
      return text(t.types[notification.type], { amount: formatMoney(amount), bank, lastFour });
    }
    default:
      // A type this page does not know yet (the API is newer): still clickable.
      return { title: t.title, body: '' };
  }
}

function text(
  template: { title: string; body: string },
  values: Record<string, string | number>,
): { title: string; body: string } {
  return { title: fill(template.title, values), body: fill(template.body, values) };
}

/** Fired on `window` by the bell each time the user's notifications change (live). */
export const NOTIFICATIONS_CHANGED = 'mr:notifications-changed';
