'use client';

import type { NotificationDto, NotificationsDto, UnreadNotificationsDto } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { getDictionary } from '@/i18n';
import { getJson, postJson } from '@/lib/client-api';
import { markRead, NotificationItem } from './notification-item';

const t = getDictionary().notifications;

/** "Notificaciones" in Mi cuenta: every notification, by pages, newest first. */
export function NotificationList({ initial }: { initial: NotificationsDto }) {
  const router = useRouter();
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [unread, setUnread] = useState(initial.unread);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function loadMore() {
    if (!cursor) return;
    setBusy(true);
    try {
      const page = await getJson<NotificationsDto>(`/api/v1/notifications?cursor=${cursor}`);
      setItems((current) => [...current, ...page.items]);
      setCursor(page.nextCursor);
      setUnread(page.unread);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function markAll() {
    setBusy(true);
    try {
      const result = await postJson<UnreadNotificationsDto>('/api/v1/notifications/read-all', {});
      setUnread(result.unread);
      const now = new Date().toISOString();
      setItems((current) => current.map((n) => ({ ...n, readAt: n.readAt ?? now })));
      router.refresh(); // the header bell
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function open(notification: NotificationDto) {
    if (notification.readAt === null) await markRead(notification.id);
    router.push(notification.link);
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl bg-card p-6 shadow-sm">
        <p>{t.empty}</p>
        <p className="text-sm text-muted-foreground">{t.emptyHint}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {failed && <Alert variant="error">{t.loadError}</Alert>}
      {unread > 0 && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={markAll} disabled={busy}>
            {t.markAllRead}
          </Button>
        </div>
      )}
      <ul
        className="divide-y overflow-hidden rounded-xl bg-card shadow-sm"
        data-testid="notification-list"
      >
        {items.map((notification) => (
          <NotificationItem key={notification.id} notification={notification} onOpen={open} />
        ))}
      </ul>
      {cursor && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={busy}>
            {t.loadMore}
          </Button>
        </div>
      )}
    </div>
  );
}
