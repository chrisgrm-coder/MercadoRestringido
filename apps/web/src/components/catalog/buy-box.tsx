'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { fill, getDictionary } from '@/i18n';
import { checkoutHref } from '@/lib/checkout';

const t = getDictionary().listing;

const MAX_PER_ORDER = 50;

/**
 * Quantity + "Buy now". Guests are sent to sign in by the /checkout guard and come back
 * here afterwards, so browsing never asks for an account.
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
  const max = Math.min(availableQuantity, MAX_PER_ORDER);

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
      <p className="text-xs text-muted-foreground">{t.simulatedNote}</p>
    </div>
  );
}
