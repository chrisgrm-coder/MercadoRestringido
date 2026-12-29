import type { OrderDto } from '@mr/contracts';
import Link from 'next/link';
import { CancelOrder } from '@/components/account/cancel-order';
import { OrderStatusBadge } from '@/components/account/order-list';
import { ShipmentCard } from '@/components/account/shipment-card';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fill, getDictionary } from '@/i18n';
import { formatDate, formatMoney, formatWeekday } from '@/lib/format';

const t = getDictionary().account;
const d = t.detail;

const subtotalOf = (order: OrderDto) => ({
  amount: (BigInt(order.unitPrice.amount) * BigInt(order.quantity)).toString(),
  currency: order.unitPrice.currency,
});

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
  const subtotal = subtotalOf(order);
  const fee = role === 'seller' && !order.cancellation ? order.saleFee : null;
  const sellerShipping = order.sellerShipping?.amount ?? '0';
  return (
    <div className="space-y-4">
      {order.cancellation && (
        <Alert data-testid="order-cancelled">
          <p>
            {fill(d.cancelled[role][order.cancellation.by], {
              day: formatWeekday(order.cancellation.at),
            })}
          </p>
          {order.cancellation.reason && (
            <p>
              {fill(d.cancelled.reason, { reason: d.cancel.reasons[order.cancellation.reason] })}
            </p>
          )}
          <p>
            {fill(d.cancelled[role][order.status === 'refunded' ? 'refunded' : 'refunding'], {
              amount: formatMoney(order.total),
            })}
          </p>
        </Alert>
      )}
      {justPaid && (
        <Alert variant="success" data-testid="purchase-confirmed">
          {d.confirmed}
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">
          {role === 'buyer' ? d.purchaseTitle : d.saleTitle}
        </h1>
        {/* Once paid, the package's own badge says where it is. */}
        {!order.shipment && (
          <span data-testid="order-status">
            <OrderStatusBadge status={order.status} />
          </span>
        )}
      </div>

      {order.shipment && <ShipmentCard order={order} shipment={order.shipment} role={role} />}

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
                {order.variationLabel && (
                  <span className="block text-sm font-normal text-muted-foreground">
                    {order.variationLabel}
                  </span>
                )}
              </Link>
              <p className="text-sm text-muted-foreground">
                {order.quantity} × {formatMoney(order.unitPrice)}
              </p>
              <p className="text-sm text-muted-foreground">
                {role === 'buyer'
                  ? fill(d.seller, { nickname: order.seller.nickname })
                  : fill(d.buyer, { nickname: order.buyer.nickname })}
              </p>
              <p className="text-xs text-muted-foreground">
                {fill(d.orderLine, { id: order.id, date: formatDate(order.createdAt) })}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{d.payment}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt>{d.products}</dt>
                <dd>{formatMoney(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{d.shipping}</dt>
                <dd>{order.shipping.amount === '0' ? d.free : formatMoney(order.shipping)}</dd>
              </div>
              <div className="flex justify-between border-t pt-2 font-medium">
                <dt>{d.total}</dt>
                <dd>{formatMoney(order.total)}</dd>
              </div>
              {fee && (
                <>
                  <div className="flex justify-between pt-2 text-muted-foreground">
                    <dt>{d.saleFee}</dt>
                    <dd>-{formatMoney(fee)}</dd>
                  </div>
                  {sellerShipping !== '0' && (
                    <div className="flex justify-between text-muted-foreground">
                      <dt>{d.sellerShipping}</dt>
                      <dd>-{formatMoney({ amount: sellerShipping, currency: fee.currency })}</dd>
                    </div>
                  )}
                  <div className="flex justify-between font-medium" data-testid="you-receive">
                    <dt>{d.youReceive}</dt>
                    <dd>
                      {formatMoney({
                        amount: (
                          BigInt(subtotal.amount) -
                          BigInt(fee.amount) -
                          BigInt(sellerShipping)
                        ).toString(),
                        currency: fee.currency,
                      })}
                    </dd>
                  </div>
                  <p className="pt-1 text-xs text-muted-foreground">
                    {sellerShipping === '0' ? d.shippingNote : d.sellerShippingNote}
                  </p>
                </>
              )}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{d.shippingAddress}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p>
              {address.streetName} {address.streetNumber}
              {address.apartment ? `, ${address.apartment}` : ''}
            </p>
            {address.references && <p>{address.references}</p>}
            <p>
              {address.city}, {address.state}
              {address.zipCode ? ` · ${address.zipCode}` : ''}
            </p>
            <p className="text-muted-foreground">
              {address.contactName} · {address.contactPhone}
            </p>
          </CardContent>
        </Card>

        {order.status === 'paid' && !order.shipment?.dispatchedAt && (
          <CancelOrder orderId={order.id} total={order.total} role={role} />
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{d.history}</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2 text-sm">
              {order.history.map((entry, index) => (
                <li key={index}>
                  <p className="font-medium">{t.status[entry.status]}</p>
                  <p className="text-muted-foreground">{formatDate(entry.at)}</p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
