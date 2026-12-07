'use client';

import type { CategoryAttributesDto, CategoryDto } from '@mr/contracts';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, getJson } from '@/lib/client-api';
import { cn } from '@/lib/utils';
import type { StepProps } from './listing-wizard';

const t = getDictionary().sellForm;

/** Root, then leaf category. Choosing a leaf loads what that category asks for. */
export function CategoryStep({
  draft,
  update,
  onNext,
  categories,
}: StepProps & { categories: CategoryDto[] }) {
  const chosen = draft.category?.path[0]?.id ?? null;
  const [rootId, setRootId] = useState<string | null>(chosen);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = categories.find((category) => category.id === rootId) ?? null;

  async function choose(leafId: string) {
    if (draft.category?.category.id === leafId) {
      onNext();
      return;
    }
    setError(null);
    setLoading(leafId);
    try {
      const category = await getJson<CategoryAttributesDto>(
        `/api/v1/categories/${encodeURIComponent(leafId)}/attributes`,
      );
      // A new category asks for different characteristics: start them over.
      update({ category, specs: {}, hasVariations: false, dimensions: {}, variationStock: {} });
      onNext();
    } catch (failure) {
      setError(errorMessage(failure instanceof ApiError ? failure : null));
    } finally {
      setLoading(null);
    }
  }

  const option = (id: string, label: string, active: boolean, onClick: () => void) => (
    <li key={id}>
      <button
        type="button"
        onClick={onClick}
        disabled={loading !== null}
        aria-pressed={active}
        className={cn(
          'flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-muted',
          active && 'bg-muted font-medium text-primary',
        )}
      >
        {label}
        <ChevronRight className="size-4 text-muted-foreground" />
      </button>
    </li>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle id="wizard-step-title">{t.category.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        {loading && <p className="text-sm text-muted-foreground">{t.category.loading}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-medium text-muted-foreground">{t.category.roots}</h3>
            <ul data-testid="sell-roots">
              {categories.map((category) =>
                option(category.id, category.name, category.id === rootId, () =>
                  setRootId(category.id),
                ),
              )}
            </ul>
          </div>
          {root && (
            <div>
              <h3 className="mb-2 text-sm font-medium text-muted-foreground">
                {fill(t.category.leaves, { name: root.name })}
              </h3>
              <ul data-testid="sell-leaves">
                {(root.children ?? []).map((leaf) =>
                  option(
                    leaf.id,
                    leaf.name,
                    draft.category?.category.id === leaf.id,
                    () => void choose(leaf.id),
                  ),
                )}
              </ul>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
