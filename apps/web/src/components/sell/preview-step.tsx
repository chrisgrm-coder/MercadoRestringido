'use client';

import type { ListingDetailDto } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, postJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { pesosToMinor, siteMoney } from '@/lib/listing-form';
import { draftCombinations, specAttributes, toCreateListing, totalStock } from './draft';
import type { StepProps } from './listing-wizard';
import { StepActions } from './step-actions';

const dictionary = getDictionary();
const t = dictionary.sellForm;
const p = t.preview;

export function PreviewStep({ draft, onBack }: StepProps) {
  const router = useRouter();
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = siteMoney(pesosToMinor(draft.price) ?? '0');
  const originalMinor = draft.originalPrice.trim() ? pesosToMinor(draft.originalPrice) : null;
  const combos = draftCombinations(draft);
  const specs = specAttributes(draft).filter((attribute) => draft.specs[attribute.id]?.trim());

  async function publish() {
    setError(null);
    setPublishing(true);
    try {
      const listing = await postJson<ListingDetailDto>('/api/v1/listings', toCreateListing(draft));
      router.push(`/account/listings?published=${listing.id}`);
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure instanceof ApiError ? failure : null));
      setPublishing(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle id="wizard-step-title">{p.title}</CardTitle>
        <p className="text-sm text-muted-foreground">{p.intro}</p>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && (
          <Alert variant="error" data-testid="sell-error">
            {error}
          </Alert>
        )}
        <div className="grid gap-6 md:grid-cols-[280px_1fr]" data-testid="sell-preview">
          <div className="space-y-2">
            {draft.pictures[0] && (
              // eslint-disable-next-line @next/next/no-img-element -- local uploads
              <img
                src={draft.pictures[0].url}
                alt=""
                className="aspect-square w-full rounded-lg object-cover"
              />
            )}
            <div className="flex gap-2 overflow-x-auto">
              {draft.pictures.slice(1).map((picture) => (
                // eslint-disable-next-line @next/next/no-img-element -- local uploads
                <img
                  key={picture.id}
                  src={picture.url}
                  alt=""
                  className="size-14 rounded object-cover"
                />
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {draft.condition === 'new' ? t.details.conditionNew : t.details.conditionUsed} ·{' '}
              {draft.category?.path.map((node) => node.name).join(' › ')}
            </p>
            <h3 className="text-xl font-semibold">{draft.title.trim()}</h3>
            {originalMinor && (
              <p className="text-sm text-muted-foreground">
                <s>{formatMoney(siteMoney(originalMinor))}</s>
              </p>
            )}
            <p className="text-3xl font-light">{formatMoney(price)}</p>
            <p className="flex flex-wrap gap-2">
              <Badge variant={draft.listingType === 'premium' ? 'success' : 'default'}>
                {draft.listingType === 'premium' ? t.details.premium : t.details.classic}
              </Badge>
              <Badge>{fill(p.stock, { count: totalStock(draft) })}</Badge>
              {combos.length > 0 && <Badge>{fill(p.variations, { count: combos.length })}</Badge>}
            </p>
            {specs.length > 0 && (
              <div>
                <h4 className="font-medium">{p.specs}</h4>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 text-sm">
                  {specs.map((attribute) => (
                    <div key={attribute.id} className="contents">
                      <dt className="text-muted-foreground">{attribute.name}</dt>
                      <dd>{draft.specs[attribute.id]}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <div>
              <h4 className="font-medium">{p.description}</h4>
              <p className="whitespace-pre-line text-sm text-muted-foreground">
                {draft.description.trim() || p.noDescription}
              </p>
            </div>
          </div>
        </div>
        <StepActions
          onBack={onBack}
          onNext={() => void publish()}
          nextLabel={publishing ? p.publishing : p.publish}
          disabled={publishing}
        />
      </CardContent>
    </Card>
  );
}
