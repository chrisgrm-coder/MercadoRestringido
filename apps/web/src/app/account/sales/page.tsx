import type { OrderListDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { OrderList } from '@/components/account/order-list';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

const t = getDictionary().account;

export const metadata: Metadata = { title: t.sales };

export default async function SalesPage() {
  const orders = await apiGet<OrderListDto>('/api/v1/orders?role=seller');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.sales}</h1>
      {orders ? (
        <OrderList orders={orders.items} role="seller" />
      ) : (
        <Alert variant="error">{t.loadError}</Alert>
      )}
    </div>
  );
}
