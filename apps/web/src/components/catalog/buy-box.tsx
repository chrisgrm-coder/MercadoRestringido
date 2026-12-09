'use client';

import type { CartDto } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AddedToCartSheet } from '@/components/cart/added-to-cart-sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { checkoutHref } from '@/lib/checkout';
import { ApiError, postJson } from '@/lib/client-api';

const t = getDictionary().listing;

const MAX_PER_ORDER = 50;

/**
 * Quantity, "Buy now" and "Add to cart". Guests are sent to sign in by the /checkout guard and
 * come back here afterwards; the cart needs no account at all.
 */
export function BuyBox({
  listingId,
  variationId,
  availableQuantity,
}: {
  listingId: string;
  /** The chosen variation, for listings that have them. */
  variationId?: string | undefined;
  availableQuantity: number;
}) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  /** The cart after the last add; the panel shows it. */
  const [cart, setCart] = useState<CartDto | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const max = Math.min(availableQuantity, MAX_PER_ORDER);

  async function addToCart() {
    if (adding) return;
    setAdding(true);
    setError(null);
    try {
      setCart(await postJson<CartDto>('/api/v1/cart/items', { listingId, variationId, quantity }));
      setPanelOpen(true);
      router.refresh(); // the header badge
    } catch (caught) {
      setError(errorMessage(caught instanceof ApiError ? caught : null));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm">
        {availableQuantity === 1 ? (
          <span className="font-medium">{t.lastOne}</span>
        ) : (
          <span className="text-muted-foreground">
            {fill(t.available, { count: availableQuantity })}
          </span>
        )}
      </p>
      <div className="flex items-center gap-3">
        <Label htmlFor="quantity">{t.quantity}</Label>
        <select
          id="quantity"
          value={quantity}
          onChange={(event) => setQuantity(Number(event.target.value))}
          className="h-9 rounded-md border bg-card px-2 text-sm"
        >
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <Button
        size="lg"
        className="w-full"
        onClick={() => router.push(checkoutHref(listingId, quantity, variationId))}
      >
        {t.buyNow}
      </Button>
      <Button
        size="lg"
        variant="outline"
        // aria-disabled, not disabled: the button keeps focus while adding, so the panel can
        // hand it back when it closes.
        aria-disabled={adding}
        className="w-full aria-disabled:opacity-50"
        onClick={() => void addToCart()}
      >
        {adding ? t.addingToCart : t.addToCart}
      </Button>
      <AddedToCartSheet
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        cart={cart}
        listingId={listingId}
        variationId={variationId}
      />
      {error && <Alert variant="error">{error}</Alert>}
      <p className="text-xs text-muted-foreground">{t.simulatedNote}</p>
    </div>
  );
}
