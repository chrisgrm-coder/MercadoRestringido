import type { NotificationsDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { NotificationList } from '@/components/notifications/notification-list';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

const t = getDictionary().notifications;

export const metadata: Metadata = { title: t.meta };

export default async function NotificationsPage() {
  const page = await apiGet<NotificationsDto>('/api/v1/notifications');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {page ? <NotificationList initial={page} /> : <Alert variant="error">{t.loadError}</Alert>}
    </div>
  );
}
