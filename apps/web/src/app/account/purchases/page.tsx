import type { OrderListDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { OrderList } from '@/components/account/order-list';
import { Alert } from '@/components/ui/alert';
import { apiGet } from '@/lib/api';

export const metadata: Metadata = { title: 'My purchases' };

export default async function PurchasesPage() {
  const orders = await apiGet<OrderListDto>('/api/v1/orders?role=buyer');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">My purchases</h1>
      {orders ? (
        <OrderList orders={orders.items} role="buyer" />
      ) : (
        <Alert variant="error">We could not load your orders. Try again in a moment.</Alert>
      )}
    </div>
  );
}
