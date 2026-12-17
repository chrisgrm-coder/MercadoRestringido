'use client';

import type { ListingType, ListingTypeQuoteDto, ListingTypeQuotesDto } from '@mr/contracts';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, type FieldErrors } from '@/components/ui/form-field';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fill, getDictionary } from '@/i18n';
import { getJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { pesosToMinor, TITLE_MAX } from '@/lib/listing-form';
import { cn } from '@/lib/utils';
import { totalStock, validateDetails } from './draft';
import type { StepProps } from './listing-wizard';
import { StepActions } from './step-actions';

const t = getDictionary().sellForm.details;

const MESSAGES: Record<string, string> = {
  title: t.titleError,
  price: t.priceError,
  original: t.originalPriceError,
  stock: t.stockError,
};

function messages(found: Record<string, string>): FieldErrors {
  return Object.fromEntries(Object.entries(found).map(([key, code]) => [key, MESSAGES[code]!]));
}

export function DetailsStep({ draft, update, onNext, onBack }: StepProps) {
  // After the first "Continuar", errors follow the draft: fixing a field clears its message.
  const [checked, setChecked] = useState(false);
  const errors: FieldErrors = checked ? messages(validateDetails(draft)) : {};
  const quotes = useQuotes(draft.category?.category.id ?? null, pesosToMinor(draft.price));

  function next() {
    setChecked(true);
    if (Object.keys(validateDetails(draft)).length === 0) onNext();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle id="wizard-step-title">{t.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <Field
          name="title"
          label={t.productTitle}
          value={draft.title}
          maxLength={TITLE_MAX}
          onChange={(event) => update({ title: event.target.value })}
          hint={fill(t.titleHint, { count: draft.title.trim().length })}
          errors={errors}
          autoComplete="off"
        />
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t.condition}</legend>
          <div className="flex gap-4 text-sm">
            {(['new', 'used'] as const).map((condition) => (
              <label key={condition} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="condition"
                  checked={draft.condition === condition}
                  onChange={() => update({ condition })}
                />
                {condition === 'new' ? t.conditionNew : t.conditionUsed}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            name="price"
            label={t.price}
            inputMode="numeric"
            placeholder="129.900"
            value={draft.price}
            onChange={(event) => update({ price: event.target.value })}
            errors={errors}
          />
          <Field
            name="originalPrice"
            label={t.originalPrice}
            inputMode="numeric"
            value={draft.originalPrice}
            onChange={(event) => update({ originalPrice: event.target.value })}
            hint={t.originalPriceHint}
            errors={errors}
          />
          {draft.hasVariations ? (
            <p className="self-end text-sm text-muted-foreground">
              {fill(t.stockFromVariations, { count: totalStock(draft) })}
            </p>
          ) : (
            <Field
              name="stock"
              label={t.stock}
              inputMode="numeric"
              value={draft.stock}
              onChange={(event) => update({ stock: event.target.value })}
              errors={errors}
            />
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t.listingType}</legend>
          {!quotes && <p className="text-sm text-muted-foreground">{t.quotePending}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {(['classic', 'premium'] as const).map((type) => (
              <TypeOption
                key={type}
                type={type}
                quote={quotes?.items.find((quote) => quote.id === type) ?? null}
                checked={draft.listingType === type}
                onChoose={() => update({ listingType: type })}
              />
            ))}
          </div>
          {quotes?.sellerShipping && (
            <p className="text-sm" data-testid="sell-seller-shipping">
              {fill(t.sellerShipping, {
                min: formatMoney(quotes.sellerShipping.min),
                max: formatMoney(quotes.sellerShipping.max),
              })}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t.simulated}</p>
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="description">{t.description}</Label>
          <Textarea
            id="description"
            rows={6}
            maxLength={5000}
            value={draft.description}
            onChange={(event) => update({ description: event.target.value })}
            aria-describedby="description-hint"
          />
          <p id="description-hint" className="text-xs text-muted-foreground">
            {t.descriptionHint}
          </p>
        </div>
        <StepActions onBack={onBack} onNext={next} />
      </CardContent>
    </Card>
  );
}

function TypeOption({
  type,
  quote,
  checked,
  onChoose,
}: {
  type: ListingType;
  quote: ListingTypeQuoteDto | null;
  checked: boolean;
  onChoose: () => void;
}) {
  const rate = quote ? `${(quote.rateBp / 100).toLocaleString('es-CO')} %` : '';
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-3 rounded-lg border p-3 text-sm',
        checked && 'border-primary ring-1 ring-primary',
      )}
      data-testid={`sell-type-${type}`}
    >
      <input
        type="radio"
        name="listingType"
        checked={checked}
        onChange={onChoose}
        className="mt-1"
      />
      <span className="space-y-1">
        <span className="block font-medium">{type === 'classic' ? t.classic : t.premium}</span>
        <span className="block text-muted-foreground">
          {type === 'classic' ? t.classicPitch : t.premiumPitch}
        </span>
        {quote && (
          <>
            <span className="block">{fill(t.fee, { fee: formatMoney(quote.fee), rate })}</span>
            {quote.fixedFee && (
              <span className="block text-xs text-muted-foreground">
                {fill(t.fixedFee, { fee: formatMoney(quote.fixedFee) })}
              </span>
            )}
            <span className="block font-medium text-success">
              {fill(t.net, { net: formatMoney(quote.net) })}
            </span>
            {quote.installments && (
              <span className="block">
                {fill(t.installments, {
                  count: quote.installments.count,
                  amount: formatMoney(quote.installments.amount),
                })}
              </span>
            )}
          </>
        )}
      </span>
    </label>
  );
}

/** Fee quotes for the typed price, fetched a moment after the seller stops typing. */
function useQuotes(categoryId: string | null, priceMinor: string | null) {
  const [quotes, setQuotes] = useState<({ key: string } & ListingTypeQuotesDto) | null>(null);
  const key = categoryId && priceMinor ? `${categoryId}:${priceMinor}` : null;
  useEffect(() => {
    if (!key || !categoryId || !priceMinor) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      getJson<ListingTypeQuotesDto>(
        `/api/v1/listing-types?${new URLSearchParams({ categoryId, price: priceMinor })}`,
      )
        .then((result) => {
          if (!cancelled) setQuotes({ key, ...result });
        })
        .catch(() => undefined); // the step still works without quotes
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, categoryId, priceMinor]);
  return quotes && quotes.key === key ? quotes : null;
}
