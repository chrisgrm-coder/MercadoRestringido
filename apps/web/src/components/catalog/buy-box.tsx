'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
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
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const max = Math.min(availableQuantity, MAX_PER_ORDER);

  async function addToCart() {
    setAdding(true);
    setAdded(false);
    setError(null);
    try {
      await postJson('/api/v1/cart/items', { listingId, variationId, quantity });
      setAdded(true);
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
        className="w-full"
        disabled={adding}
        onClick={() => void addToCart()}
      >
        {adding ? t.addingToCart : t.addToCart}
      </Button>
      {added && (
        <p role="status" className="text-sm text-success">
          {t.addedToCart}{' '}
          <Link href="/cart" className="font-medium text-primary hover:underline">
            {t.seeCart}
          </Link>
        </p>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      <p className="text-xs text-muted-foreground">{t.simulatedNote}</p>
    </div>
  );
}
