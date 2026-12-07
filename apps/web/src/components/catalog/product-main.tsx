'use client';

import type { ListingDetailDto } from '@mr/contracts';
import { type ReactNode, useState } from 'react';
import { BuyBox } from '@/components/catalog/buy-box';
import { Gallery } from '@/components/catalog/gallery';
import { Badge } from '@/components/ui/badge';
import { fill, getDictionary } from '@/i18n';
import { cn } from '@/lib/utils';
import {
  type Selection,
  choose,
  existsInStock,
  initialSelection,
  isAvailable,
  selectedVariation,
} from '@/lib/variations';

const t = getDictionary().listing;

type Props = {
  listing: Pick<
    ListingDetailDto,
    | 'id'
    | 'title'
    | 'status'
    | 'pictures'
    | 'availableQuantity'
    | 'variations'
    | 'variationAttributes'
  >;
  /** Server-rendered title, price and installments. */
  info: ReactNode;
  /** Server-rendered seller box. */
  aside: ReactNode;
};

/**
 * Gallery + variation picker + buy box: the parts that change together when the shopper
 * picks a colour or a size (picture, stock, what "Comprar ahora" buys).
 */
export function ProductMain({ listing, info, aside }: Props) {
  const { variations, variationAttributes } = listing;
  const [selection, setSelection] = useState<Selection>(() => initialSelection(variations));
  const variation = selectedVariation(variations, selection);
  const hasVariations = variations.length > 0;

  const stock = hasVariations ? (variation?.availableQuantity ?? 0) : listing.availableQuantity;
  const buyable = listing.status === 'active' && stock > 0;
  const picture = variation?.pictureUrl;
  const pictures = picture
    ? [picture, ...listing.pictures.filter((url) => url !== picture)]
    : listing.pictures;

  return (
    <>
      {/* A new variation picture restarts the gallery on it. */}
      <Gallery key={picture ?? 'listing'} pictures={pictures} title={listing.title} />

      <div className="space-y-5">
        {info}

        {variationAttributes.map((attribute) => (
          <fieldset key={attribute.id} className="space-y-2">
            <legend className="text-sm">
              {fill(t.variationChosen, { name: attribute.name })}{' '}
              <strong>{selection[attribute.id]}</strong>
            </legend>
            <div className="flex flex-wrap gap-2">
              {attribute.values.map((value) => {
                const selected = selection[attribute.id] === value;
                const soldOut = !existsInStock(variations, attribute.id, value);
                const fits = isAvailable(variations, selection, attribute.id, value);
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    disabled={soldOut}
                    title={soldOut ? t.soldOut : undefined}
                    onClick={() => setSelection(choose(variations, selection, attribute.id, value))}
                    className={cn(
                      'min-w-10 rounded-md border px-3 py-1.5 text-sm',
                      selected ? 'border-2 border-primary font-medium' : 'hover:border-primary',
                      !fits && !selected && 'border-dashed text-muted-foreground',
                      soldOut && 'cursor-not-allowed line-through opacity-50',
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        {buyable ? (
          <BuyBox
            // Reset the quantity when the variation (and so the stock) changes.
            key={variation?.id ?? 'listing'}
            listingId={listing.id}
            variationId={variation?.id}
            availableQuantity={stock}
          />
        ) : (
          <Badge variant="danger">{t.notAvailable}</Badge>
        )}

        {aside}
      </div>
    </>
  );
}
