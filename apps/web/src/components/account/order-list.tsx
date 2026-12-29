import type { OrderListDto, OrderStatus } from '@mr/contracts';
import Link from 'next/link';
import { ShipmentBadge } from '@/components/account/shipment-card';
import { Badge } from '@/components/ui/badge';
import { fill, getDictionary } from '@/i18n';
import { formatDate, formatMoney } from '@/lib/format';

const t = getDictionary().account;

const VARIANT: Record<OrderStatus, 'success' | 'warning' | 'danger' | 'default'> = {
  paid: 'success',
  pending_cancel: 'warning',
  pending_payment: 'warning',
  payment_rejected: 'danger',
  cancelled: 'default',
  refunded: 'default',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={VARIANT[status]}>{t.status[status]}</Badge>;
}

export function OrderList({
  orders,
  role,
  filtered,
}: {
  orders: OrderListDto['items'];
  role: 'buyer' | 'seller';
  /** Whether a filter is on: an empty list then means "none like that". */
  filtered?: boolean;
}) {
  if (orders.length === 0) {
    return (
      <div className="rounded-xl bg-card p-8 text-center shadow-sm">
        <p className="font-medium">
          {filtered ? t.filters.empty : role === 'buyer' ? t.emptyBuyer : t.emptySeller}
        </p>
        {role === 'buyer' && !filtered && (
          <Link href="/" className="mt-2 inline-block text-sm text-primary hover:underline">
            {t.startBrowsing}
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
              {order.variationLabel && (
                <p className="truncate text-sm text-muted-foreground">{order.variationLabel}</p>
              )}
              <p className="text-sm text-muted-foreground">
                {order.quantity} × {formatMoney(order.unitPrice)} ·{' '}
                {role === 'buyer'
                  ? fill(t.sellerLine, { nickname: order.seller.nickname })
                  : fill(t.buyerLine, { nickname: order.buyer.nickname })}{' '}
                · {formatDate(order.createdAt)}
              </p>
            </div>
            <div className="space-y-1 text-right">
              <p className="font-medium">{formatMoney(order.total)}</p>
              {order.shipment ? (
                <ShipmentBadge shipment={order.shipment} role={role} />
              ) : (
                <OrderStatusBadge status={order.status} />
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
