import type { OrderDto, OrderStatus } from '@mr/contracts';
import Link from 'next/link';
import { OrderStatusBadge } from '@/components/account/order-list';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate, formatMoney } from '@/lib/format';

const HISTORY_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  payment_rejected: 'Payment rejected',
  paid: 'Paid',
  cancelled: 'Cancelled',
};

export function OrderDetail({
  order,
  role,
  justPaid,
}: {
  order: OrderDto;
  role: 'buyer' | 'seller';
  justPaid?: boolean;
}) {
  const address = order.shippingAddress;
  return (
    <div className="space-y-4">
      {justPaid && (
        <Alert variant="success" data-testid="purchase-confirmed">
          Payment approved! We emailed you the receipt. The seller has been notified.
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{role === 'buyer' ? 'Purchase' : 'Sale'} details</h1>
        <span data-testid="order-status">
          <OrderStatusBadge status={order.status} />
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardContent className="flex gap-4 pt-6">
            {order.pictureUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- local SVG files
              <img src={order.pictureUrl} alt="" className="size-20 rounded-md object-cover" />
            )}
            <div className="space-y-1">
              <Link href={`/listing/${order.listingId}`} className="font-medium hover:underline">
                {order.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                {order.quantity} × {formatMoney(order.unitPrice)}
              </p>
              <p className="text-sm text-muted-foreground">
                {role === 'buyer'
                  ? `Seller: ${order.seller.nickname}`
                  : `Buyer: ${order.buyer.nickname}`}
              </p>
              <p className="text-xs text-muted-foreground">
                Order {order.id} · placed {formatDate(order.createdAt)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt>Products</dt>
                <dd>
                  {formatMoney({
                    amount: (BigInt(order.unitPrice.amount) * BigInt(order.quantity)).toString(),
                    currency: order.unitPrice.currency,
                  })}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Shipping</dt>
                <dd>{order.shipping.amount === '0' ? 'Free' : formatMoney(order.shipping)}</dd>
              </div>
              <div className="flex justify-between border-t pt-2 font-medium">
                <dt>Total</dt>
                <dd>{formatMoney(order.total)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Shipping address</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p>
              {address.streetName} {address.streetNumber}
              {address.apartment ? `, ${address.apartment}` : ''}
            </p>
            <p>
              {address.zipCode} {address.city}, {address.state}
            </p>
            <p className="text-muted-foreground">
              {address.contactName} · {address.contactPhone}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">History</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2 text-sm">
              {order.history.map((entry, index) => (
                <li key={index}>
                  <p className="font-medium">{HISTORY_LABELS[entry.status]}</p>
                  <p className="text-muted-foreground">
                    {formatDate(entry.at)}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
