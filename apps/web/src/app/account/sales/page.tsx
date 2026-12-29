import type { OrderListDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { OrderFilters, parseOrderFilter } from '@/components/account/order-filters';
import { OrderList } from '@/components/account/order-list';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

const t = getDictionary().account;

export const metadata: Metadata = { title: t.sales };

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const filter = parseOrderFilter((await searchParams).status);
  const orders = await apiGet<OrderListDto>(
    `/api/v1/orders?role=seller${filter ? `&status=${filter}` : ''}`,
  );
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.sales}</h1>
      <OrderFilters role="seller" current={filter} />
      {orders ? (
        <OrderList orders={orders.items} role="seller" filtered={filter !== undefined} />
      ) : (
        <Alert variant="error">{t.loadError}</Alert>
      )}
    </div>
  );
}
