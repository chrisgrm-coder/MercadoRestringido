'use client';

import type { NotificationDto, NotificationsDto, UnreadNotificationsDto } from '@mr/contracts';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fill, getDictionary } from '@/i18n';
import { getJson, postJson } from '@/lib/client-api';
import { NOTIFICATIONS_CHANGED } from '@/lib/notifications';
import { markRead, NotificationItem } from './notification-item';

const t = getDictionary().notifications;
const LATEST = 8;

/**
 * The header bell: the unread count, kept live by the API's event stream, and the latest
 * notifications in a menu.
 */
export function NotificationBell({ initialUnread }: { initialUnread: number }) {
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const isOpen = useRef(false);

  const load = useCallback(async () => {
    try {
      const page = await getJson<NotificationsDto>(`/api/v1/notifications?limit=${LATEST}`);
      setItems(page.items);
      setUnread(page.unread);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  // The browser reconnects by itself when the stream drops (the API asks for 5 s).
  useEffect(() => {
    const events = new EventSource('/api/v1/notifications/stream');
    events.addEventListener('unread', (event) => {
      const { unread: count } = JSON.parse(
        (event as MessageEvent<string>).data,
      ) as UnreadNotificationsDto;
      setUnread(count);
      // Pages showing something live (a conversation) refresh themselves.
      window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
      // A new notification while the menu is open shows up in it.
      if (isOpen.current) void load();
    });
    return () => events.close();
  }, [load]);

  useEffect(() => {
    isOpen.current = open;
  }, [open]);

  function toggle() {
    if (!open) void load();
    setOpen(!open);
  }

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('click', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function openNotification(notification: NotificationDto) {
    setOpen(false);
    if (notification.readAt === null) {
      const count = await markRead(notification.id);
      if (count !== null) setUnread(count);
    }
    router.push(notification.link);
  }

  async function markAll() {
    try {
      const { unread: count } = await postJson<UnreadNotificationsDto>(
        '/api/v1/notifications/read-all',
        {},
      );
      setUnread(count);
      const now = new Date().toISOString();
      setItems((current) => current?.map((n) => ({ ...n, readAt: n.readAt ?? now })) ?? null);
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread > 0 ? fill(t.bellWithCount, { count: unread }) : t.bell}
        data-testid="notification-bell"
        className="relative inline-flex items-center hover:opacity-90"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span
            className="absolute -top-2 -right-2.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 font-semibold text-accent-foreground"
            data-testid="notification-count"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t.title}
          className="absolute right-0 z-20 mt-2 w-80 overflow-hidden rounded-md bg-card text-foreground shadow-lg"
        >
          <div className="flex items-center justify-between border-b px-3 py-2">
            <p className="text-sm font-semibold">{t.title}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-xs text-primary hover:underline"
              >
                {t.markAllRead}
              </button>
            )}
          </div>
          {failed ? (
            <p className="px-3 py-4 text-sm text-destructive">{t.loadError}</p>
          ) : items === null ? (
            <div className="h-24 animate-pulse bg-muted/50" />
          ) : items.length === 0 ? (
            <div className="px-3 py-4 text-sm">
              <p>{t.empty}</p>
              <p className="text-muted-foreground">{t.emptyHint}</p>
            </div>
          ) : (
            <ul className="max-h-96 divide-y overflow-y-auto" data-testid="notification-menu">
              {items.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onOpen={openNotification}
                  compact
                />
              ))}
            </ul>
          )}
          <Link
            href="/account/notifications"
            onClick={() => setOpen(false)}
            className="block border-t px-3 py-2 text-center text-sm text-primary hover:bg-muted"
          >
            {t.seeAll}
          </Link>
        </div>
      )}
    </div>
  );
}
