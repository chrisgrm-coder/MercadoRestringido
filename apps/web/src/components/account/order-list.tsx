import type { OrderListDto, OrderStatus } from '@mr/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatMoney } from '@/lib/format';

const STATUS: Record<
  OrderStatus,
  { label: string; variant: 'success' | 'warning' | 'danger' | 'default' }
> = {
  paid: { label: 'Paid', variant: 'success' },
  pending_payment: { label: 'Waiting for payment', variant: 'warning' },
  payment_rejected: { label: 'Payment rejected', variant: 'danger' },
  cancelled: { label: 'Cancelled', variant: 'default' },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, variant } = STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}

export function OrderList({
  orders,
  role,
}: {
  orders: OrderListDto['items'];
  role: 'buyer' | 'seller';
}) {
  if (orders.length === 0) {
    return (
      <div className="rounded-xl bg-card p-8 text-center shadow-sm">
        <p className="font-medium">
          {role === 'buyer' ? 'You have not bought anything yet.' : 'No sales yet.'}
        </p>
        {role === 'buyer' && (
          <Link href="/" className="mt-2 inline-block text-sm text-primary hover:underline">
            Start browsing
          </Link>
        )}
      </div>
    );
  }
  return (
    <ul className="divide-y overflow-hidden rounded-xl bg-card shadow-sm">
      {orders.map((order) => (
        <li key={order.id} data-testid="order-row">
          <Link
            href={
              role === 'buyer' ? `/account/purchases/${order.id}` : `/account/sales/${order.id}`
            }
            className="flex items-center gap-4 p-4 hover:bg-muted/50"
          >
            {order.pictureUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- local SVG files
              <img src={order.pictureUrl} alt="" className="size-14 rounded-md object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{order.title}</p>
              <p className="text-sm text-muted-foreground">
                {order.quantity} × {formatMoney(order.unitPrice)} ·{' '}
                {role === 'buyer'
                  ? `Seller ${order.seller.nickname}`
                  : `Buyer ${order.buyer.nickname}`}{' '}
                · {formatDate(order.createdAt)}
              </p>
            </div>
            <div className="space-y-1 text-right">
              <p className="font-medium">{formatMoney(order.total)}</p>
              <OrderStatusBadge status={order.status} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
