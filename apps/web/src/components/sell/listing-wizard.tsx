'use client';

import type { CategoryDto } from '@mr/contracts';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { fill, getDictionary } from '@/i18n';
import { cn } from '@/lib/utils';
import { AttributesStep } from './attributes-step';
import { CategoryStep } from './category-step';
import { DetailsStep } from './details-step';
import { type Draft, EMPTY_DRAFT } from './draft';
import { PicturesStep } from './pictures-step';
import { PreviewStep } from './preview-step';

const t = getDictionary().sellForm;

const STEPS = ['category', 'attributes', 'details', 'pictures', 'preview'] as const;
export type StepId = (typeof STEPS)[number];

/** Props every step receives. */
export interface StepProps {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  onNext: () => void;
  onBack: () => void;
}

/**
 * The listing wizard: category → characteristics (and variations) → price and conditions →
 * pictures → preview. Everything stays in the browser until "Publicar".
 */
export function ListingWizard({ categories }: { categories: CategoryDto[] }) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [step, setStep] = useState(0);
  const [furthest, setFurthest] = useState(0);

  const go = (index: number) => {
    setStep(index);
    setFurthest((current) => Math.max(current, index));
    window.scrollTo({ top: 0 });
  };
  const props: StepProps = {
    draft,
    update: (patch) => setDraft((current) => ({ ...current, ...patch })),
    onNext: () => go(Math.min(step + 1, STEPS.length - 1)),
    onBack: () => go(Math.max(step - 1, 0)),
  };
  const current = STEPS[step]!;

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <nav aria-label={t.title} className="h-fit rounded-xl bg-card p-3 shadow-sm">
        <p className="px-2 pb-2 text-xs text-muted-foreground">
          {fill(t.stepOf, { step: step + 1, total: STEPS.length })}
        </p>
        <ol className="space-y-1">
          {STEPS.map((id, index) => {
            const done = index < step || (index <= furthest && index !== step);
            const reachable = index <= furthest && (index === 0 || draft.category !== null);
            return (
              <li key={id}>
                <button
                  type="button"
                  disabled={!reachable}
                  onClick={() => go(index)}
                  aria-current={index === step ? 'step' : undefined}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                    index === step ? 'bg-muted font-medium text-primary' : 'hover:bg-muted',
                    !reachable && 'pointer-events-none opacity-50',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border text-xs',
                      done && 'border-success bg-success text-white',
                    )}
                  >
                    {done ? <Check className="size-3" /> : index + 1}
                  </span>
                  {t.steps[id]}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      <section aria-labelledby="wizard-step-title" data-testid={`sell-step-${current}`}>
        {current === 'category' && <CategoryStep {...props} categories={categories} />}
        {current === 'attributes' && <AttributesStep {...props} />}
        {current === 'details' && <DetailsStep {...props} />}
        {current === 'pictures' && <PicturesStep {...props} />}
        {current === 'preview' && <PreviewStep {...props} />}
      </section>
    </div>
  );
}
