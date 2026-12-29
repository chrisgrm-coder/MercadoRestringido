'use client';

import type { SellerListingDto, UpdateListingInput } from '@mr/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, type FieldErrors } from '@/components/ui/form-field';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, sendJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { parseUnits, pesosToMinor, siteMoney } from '@/lib/listing-form';

const t = getDictionary().myListings;

const STATUS_BADGE = { active: 'success', paused: 'warning', closed: 'default' } as const;

/** One of my listings, with pause/activate/close and a quick price and stock edit. */
export function MyListingRow({ listing }: { listing: SellerListingDto }) {
  const router = useRouter();
  const [mode, setMode] = useState<'view' | 'edit' | 'confirmClose'>('view');
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function run(action: () => Promise<unknown>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        await action();
        after?.();
        router.refresh();
      } catch (failure) {
        setError(errorMessage(failure instanceof ApiError ? failure : null));
      }
    });
  }
  const status = (action: 'pause' | 'activate' | 'close') =>
    run(
      () => sendJson('POST', `/api/v1/listings/${listing.id}/${action}`),
      () => setMode('view'),
    );

  return (
    <li data-testid="my-listing" data-listing-id={listing.id}>
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="flex flex-wrap gap-4">
            {listing.pictureUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- local files
              <img src={listing.pictureUrl} alt="" className="size-20 rounded-md object-cover" />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <Link href={`/listing/${listing.id}`} className="font-medium hover:underline">
                {listing.title}
              </Link>
              <p className="flex flex-wrap gap-2">
                <Badge variant={STATUS_BADGE[listing.status]} data-testid="my-listing-status">
                  {t.status[listing.status]}
                </Badge>
                <Badge>{t.type[listing.listingType]}</Badge>
              </p>
              <p className="text-sm text-muted-foreground">
                {fill(t.stock, { count: listing.availableQuantity })} ·{' '}
                {fill(t.sold, { count: listing.soldQuantity })}
              </p>
            </div>
            <div className="space-y-1 text-right">
              <p className="text-lg font-medium">{formatMoney(listing.price)}</p>
              <p className="text-xs text-muted-foreground">
                {fill(t.net, { net: formatMoney(listing.net), fee: formatMoney(listing.fee) })}
                {listing.freeShipping && <span className="block">{t.freeShipping}</span>}
              </p>
            </div>
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          {listing.status !== 'closed' && mode === 'view' && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setMode('edit')}>
                {t.edit}
              </Button>
              {listing.status === 'active' ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => status('pause')}>
                  {t.pause}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => status('activate')}
                >
                  {t.activate}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setMode('confirmClose')}>
                {t.close}
              </Button>
            </div>
          )}
          {mode === 'confirmClose' && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t.confirmClose}</span>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => status('close')}
              >
                {t.confirmYes}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMode('view')}>
                {t.cancel}
              </Button>
            </div>
          )}
          {mode === 'edit' && (
            <QuickEdit
              listing={listing}
              busy={busy}
              onCancel={() => setMode('view')}
              onSave={(input) =>
                run(
                  () => sendJson('PATCH', `/api/v1/listings/${listing.id}`, input),
                  () => setMode('view'),
                )
              }
            />
          )}
        </CardContent>
      </Card>
    </li>
  );
}

/** Price and stock (per variation when it has them). */
function QuickEdit({
  listing,
  busy,
  onSave,
  onCancel,
}: {
  listing: SellerListingDto;
  busy: boolean;
  onSave: (input: UpdateListingInput) => void;
  onCancel: () => void;
}) {
  const major = (BigInt(listing.price.amount) / 100n).toString();
  const [price, setPrice] = useState(major);
  const [stock, setStock] = useState(String(listing.availableQuantity));
  const [variationStock, setVariationStock] = useState<Record<string, string>>(
    Object.fromEntries(listing.variations.map((v) => [v.id, String(v.availableQuantity)])),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const clear = (name: string) =>
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([k]) => k !== name)));

  function save() {
    const found: FieldErrors = {};
    const priceMinor = pesosToMinor(price);
    if (!priceMinor) found.price = t.priceError;
    const input: UpdateListingInput = priceMinor ? { price: siteMoney(priceMinor) } : {};
    if (listing.variations.length > 0) {
      const variations = listing.variations.map((variation) => ({
        id: variation.id,
        availableQuantity: parseUnits(variationStock[variation.id] ?? ''),
      }));
      for (const variation of variations) {
        if (variation.availableQuantity === null) found[`stock-${variation.id}`] = t.stockError;
      }
      input.variations = variations.map((v) => ({
        id: v.id,
        availableQuantity: v.availableQuantity ?? 0,
      }));
    } else {
      const units = parseUnits(stock);
      if (units === null) found.stock = t.stockError;
      else input.availableQuantity = units;
    }
    setErrors(found);
    if (Object.keys(found).length === 0) onSave(input);
  }

  return (
    <div className="space-y-3 rounded-lg border p-3" data-testid="quick-edit">
      <p className="text-sm font-medium">{t.editTitle}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          name="price"
          label={t.price}
          inputMode="numeric"
          value={price}
          onChange={(event) => {
            setPrice(event.target.value);
            clear('price');
          }}
          errors={errors}
        />
        {listing.variations.length === 0 ? (
          <Field
            name="stock"
            label={t.stockLabel}
            inputMode="numeric"
            value={stock}
            onChange={(event) => {
              setStock(event.target.value);
              clear('stock');
            }}
            errors={errors}
          />
        ) : (
          listing.variations.map((variation) => (
            <Field
              key={variation.id}
              name={`stock-${variation.id}`}
              label={variation.label}
              inputMode="numeric"
              value={variationStock[variation.id] ?? ''}
              onChange={(event) => {
                const value = event.target.value;
                setVariationStock((current) => ({ ...current, [variation.id]: value }));
                clear(`stock-${variation.id}`);
              }}
              errors={errors}
            />
          ))
        )}
      </div>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={save}>
          {busy ? t.saving : t.save}
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </div>
  );
}
