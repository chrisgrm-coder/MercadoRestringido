'use client';

import type { NotificationDto, UnreadNotificationsDto } from '@mr/contracts';
import { getDictionary } from '@/i18n';
import { postJson } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { notificationText } from '@/lib/notifications';
import { cn } from '@/lib/utils';

const t = getDictionary().notifications;

/** Marks one notification as read; resolves to the new unread count (null if it failed). */
export async function markRead(id: string): Promise<number | null> {
  try {
    const { unread } = await postJson<UnreadNotificationsDto>('/api/v1/notifications/read', {
      ids: [id],
    });
    return unread;
  } catch {
    return null; // still open it: being read is not worth an error
  }
}

/** One line of the bell or of the notifications page; opening it goes to its link. */
export function NotificationItem({
  notification,
  onOpen,
  compact = false,
}: {
  notification: NotificationDto;
  onOpen: (notification: NotificationDto) => void;
  compact?: boolean;
}) {
  const { title, body } = notificationText(notification);
  const unread = notification.readAt === null;
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(notification)}
        data-testid="notification"
        data-type={notification.type}
        data-link={notification.link}
        data-unread={unread || undefined}
        className={cn(
          'flex w-full gap-3 text-left hover:bg-muted',
          compact ? 'px-3 py-2' : 'px-4 py-3',
          unread && 'bg-primary/5',
        )}
      >
        <span
          className={cn(
            'mt-1.5 size-2 shrink-0 rounded-full',
            unread ? 'bg-accent' : 'bg-transparent',
          )}
          aria-hidden
        />
        <span className="min-w-0 space-y-0.5">
          <span className={cn('block text-sm', unread && 'font-semibold')}>
            {title}
            {unread && <span className="sr-only"> ({t.unread})</span>}
          </span>
          {body && (
            <span className={cn('block text-sm text-muted-foreground', compact && 'line-clamp-2')}>
              {body}
            </span>
          )}
          <span className="block text-xs text-muted-foreground">
            {formatDate(notification.createdAt)}
          </span>
        </span>
      </button>
    </li>
  );
}
