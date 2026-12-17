import type { OrderListDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { OrderFilters, parseOrderFilter } from '@/components/account/order-filters';
import { OrderList } from '@/components/account/order-list';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

const t = getDictionary().account;

export const metadata: Metadata = { title: t.purchases };

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string; status?: string }>;
}) {
  const { paid, status } = await searchParams;
  const filter = parseOrderFilter(status);
  const orders = await apiGet<OrderListDto>(
    `/api/v1/orders?role=buyer${filter ? `&status=${filter}` : ''}`,
  );
  return (
    <div className="space-y-4">
      {paid === '1' && (
        <Alert variant="success" data-testid="purchase-confirmed">
          {t.detail.confirmedMany}
        </Alert>
      )}
      <h1 className="text-2xl font-semibold">{t.purchases}</h1>
      <OrderFilters role="buyer" current={filter} />
      {orders ? (
        <OrderList orders={orders.items} role="buyer" filtered={filter !== undefined} />
      ) : (
        <Alert variant="error">{t.loadError}</Alert>
      )}
    </div>
  );
}
