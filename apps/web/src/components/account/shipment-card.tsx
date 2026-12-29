import type { OrderDto, ShipmentDto } from '@mr/contracts';
import { ShipmentActions } from '@/components/account/shipment-actions';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fill, getDictionary } from '@/i18n';
import { formatDate } from '@/lib/format';
import { shipmentHeadline } from '@/lib/shipment';
import { cn } from '@/lib/utils';

const t = getDictionary().shipment;

const VARIANT = {
  handling: 'warning',
  ready_to_ship: 'warning',
  shipped: 'default',
  delivered: 'success',
  cancelled: 'default',
} as const;

export function ShipmentBadge({
  shipment,
  role,
}: {
  shipment: ShipmentDto;
  role: 'buyer' | 'seller';
}) {
  return (
    <Badge variant={VARIANT[shipment.status]} data-testid="shipment-status">
      {t.status[role][shipment.status]}
    </Badge>
  );
}

/** The package an order travels in: when it arrives, its tracking and the seller's next step. */
export function ShipmentCard({
  order,
  shipment,
  role,
}: {
  order: OrderDto;
  shipment: ShipmentDto;
  role: 'buyer' | 'seller';
}) {
  const others = shipment.items.filter((item) => item.orderId !== order.id);
  const late = role === 'seller' && shipment.late && !shipment.dispatchedAt;
  return (
    <Card data-testid="shipment">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle
            className={cn('text-lg', late && 'text-destructive')}
            data-testid="shipment-headline"
          >
            {shipmentHeadline(shipment, role)}
          </CardTitle>
          <ShipmentBadge shipment={shipment} role={role} />
        </div>
        <p className="text-sm text-muted-foreground">
          {fill(t.tracking, { number: shipment.trackingNumber })}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {others.length > 0 && (
          <div className="text-sm text-muted-foreground">
            <p>{t.alsoInside}</p>
            <ul className="list-inside list-disc">
              {others.map((item) => (
                <li key={item.orderId}>
                  {item.quantity} × {item.title}
                </li>
              ))}
            </ul>
          </div>
        )}
        {role === 'seller' && !shipment.dispatchedAt && (
          <ShipmentActions shipmentId={shipment.id} printed={shipment.status === 'ready_to_ship'} />
        )}
        <ol className="text-sm" data-testid="tracking">
          {[...shipment.events].reverse().map((event, index) => (
            <li key={event.step} className="relative flex gap-3 pb-4 last:pb-0">
              {index < shipment.events.length - 1 && (
                <span aria-hidden className="absolute left-[5px] top-3 h-full w-0.5 bg-border" />
              )}
              <span
                aria-hidden
                className={cn(
                  'relative mt-1 size-3 shrink-0 rounded-full',
                  index === 0 ? 'bg-primary' : 'bg-border',
                )}
              />
              <div>
                <p className={cn(index === 0 && 'font-medium')}>{t.steps[event.step]}</p>
                <p className="text-xs text-muted-foreground">{formatDate(event.at)}</p>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
