'use client';

import { type CartDto, type CartItemDto, MAX_CART_ITEM_QUANTITY } from '@mr/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { FreeShippingProgress } from '@/components/cart/free-shipping-progress';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { CART_CHECKOUT_HREF } from '@/lib/checkout';
import { ApiError, sendJson } from '@/lib/client-api';
import { formatMoney, formatWeekday } from '@/lib/format';
import { shippingLabel } from '@/lib/shipment';
import { cn } from '@/lib/utils';

const t = getDictionary().cart;

/**
 * The cart, one card per seller (a package ships together), and the purchase summary. Every
 * change answers with the whole cart, so prices, shipping and totals always come from the API.
 */
export function CartView({ cart: initial }: { cart: CartDto }) {
  const router = useRouter();
  const [cart, setCart] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function change(request: () => Promise<CartDto>) {
    setError(null);
    startTransition(async () => {
      try {
        setCart(await request());
        router.refresh(); // the header badge (and the empty state when the last item goes)
      } catch (failure) {
        setError(errorMessage(failure instanceof ApiError ? failure : null));
      }
    });
  }

  const setQuantity = (item: CartItemDto, quantity: number) =>
    change(() => sendJson<CartDto>('PATCH', `/api/v1/cart/items/${item.id}`, { quantity }));
  const needsReview = cart.packages.some((pkg) =>
    pkg.items.some((item) => item.status === 'insufficient_stock'),
  );
  const remove = (item: CartItemDto) =>
    change(() => sendJson<CartDto>('DELETE', `/api/v1/cart/items/${item.id}`));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        {cart.packages.map((pkg) => (
          <Card key={pkg.seller.id} data-testid="cart-package">
            <CardContent className="space-y-4 pt-6">
              <div>
                <h2 className="font-semibold">
                  {fill(t.packageFrom, { seller: pkg.seller.nickname })}
                </h2>
                <p className="text-xs text-muted-foreground">{t.packageNote}</p>
              </div>
              <ul className="divide-y">
                {pkg.items.map((item) => (
                  <CartItemRow
                    key={item.id}
                    item={item}
                    busy={busy}
                    onQuantity={(quantity) => setQuantity(item, quantity)}
                    onRemove={() => remove(item)}
                  />
                ))}
              </ul>
              {pkg.items.some((item) => item.status !== 'unavailable') && (
                <p className="flex justify-between text-sm" data-testid="package-shipping">
                  <span>
                    {t.shipping}
                    {pkg.estimatedDelivery && (
                      <span className="text-muted-foreground">
                        {' · '}
                        {fill(t.arrives, { day: formatWeekday(pkg.estimatedDelivery) })}
                      </span>
                    )}
                  </span>
                  <span className={cn(pkg.shipping.amount === '0' && 'text-success font-medium')}>
                    {pkg.shipping.amount === '0' ? t.freeShipping : formatMoney(pkg.shipping)}
                  </span>
                </p>
              )}
              <FreeShippingProgress pkg={pkg} />
            </CardContent>
          </Card>
        ))}
      </div>

      <aside>
        <Card className="lg:sticky lg:top-4">
          <CardContent className="space-y-3 pt-6" data-testid="cart-summary">
            <h2 className="font-semibold">{t.summary}</h2>
            {cart.total && cart.subtotal && cart.shipping ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt>{fill(t.products, { count: cart.itemCount })}</dt>
                  <dd>{formatMoney(cart.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>{shippingLabel(cart.shippingTo)}</dt>
                  <dd className={cn(cart.shipping.amount === '0' && 'text-success font-medium')}>
                    {cart.shipping.amount === '0' ? t.freeShipping : formatMoney(cart.shipping)}
                  </dd>
                </div>
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <dt>{t.total}</dt>
                  <dd data-testid="cart-total">{formatMoney(cart.total)}</dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">{t.nothingToBuy}</p>
            )}
            {cart.total &&
              (needsReview ? (
                <p className="text-sm font-medium" data-testid="cart-review">
                  {t.reviewFirst}
                </p>
              ) : (
                <Link
                  href={CART_CHECKOUT_HREF}
                  className={cn(buttonVariants({ size: 'lg' }), 'w-full')}
                  data-testid="cart-checkout"
                >
                  {t.checkout}
                </Link>
              ))}
            {cart.total && cart.shippingTo.estimated && (
              <p className="text-xs text-muted-foreground">{t.estimatedNote}</p>
            )}
            <p className="text-xs text-muted-foreground">{t.simulatedNote}</p>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}

function CartItemRow({
  item,
  busy,
  onQuantity,
  onRemove,
}: {
  item: CartItemDto;
  busy: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const unavailable = item.status === 'unavailable';
  const max = Math.max(1, Math.min(item.availableQuantity, MAX_CART_ITEM_QUANTITY));
  // Keep the current quantity selectable even when stock dropped below it.
  const options = Array.from({ length: Math.max(max, item.quantity) }, (_, i) => i + 1);

  return (
    <li
      className="flex flex-wrap gap-4 py-4 first:pt-0 last:pb-0"
      data-testid="cart-item"
      data-listing-id={item.listingId}
    >
      {item.pictureUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- local files
        <img
          src={item.pictureUrl}
          alt=""
          className={cn('size-16 rounded-md object-cover', unavailable && 'opacity-50')}
        />
      ) : (
        <div className="size-16 rounded-md bg-muted" />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <Link href={`/listing/${item.listingId}`} className="font-medium hover:underline">
          {item.title}
        </Link>
        {item.variationLabel && (
          <p className="text-xs text-muted-foreground">{item.variationLabel}</p>
        )}
        {unavailable && <Badge variant="danger">{t.unavailable}</Badge>}
        {item.status === 'insufficient_stock' && (
          <Badge variant="warning">
            {fill(t.insufficientStock, { count: item.availableQuantity })}
          </Badge>
        )}
        {item.previousUnitPrice && !unavailable && (
          <p className="text-xs text-muted-foreground" data-testid="price-changed">
            {fill(t.priceChanged, { price: formatMoney(item.previousUnitPrice) })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 pt-1 text-sm">
          {!unavailable && (
            <select
              aria-label={fill(t.quantityFor, { title: item.title })}
              value={item.quantity}
              disabled={busy}
              onChange={(event) => onQuantity(Number(event.target.value))}
              className="h-8 rounded-md border bg-card px-2"
            >
              {options.map((n) => (
                <option key={n} value={n} disabled={n > max}>
                  {n}
                </option>
              ))}
            </select>
          )}
          <Button
            variant="link"
            size="sm"
            className="h-auto px-0"
            disabled={busy}
            aria-label={fill(t.removeItem, { title: item.title })}
            onClick={onRemove}
          >
            {t.remove}
          </Button>
        </div>
      </div>
      {!unavailable && (
        <p className="font-semibold" data-testid="cart-item-subtotal">
          {formatMoney(item.subtotal)}
        </p>
      )}
    </li>
  );
}
