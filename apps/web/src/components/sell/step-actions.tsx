import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { getDictionary } from '@/i18n';

const t = getDictionary().sellForm;

/** "Volver" and the step's main action, at the bottom of each step. */
export function StepActions({
  onBack,
  onNext,
  nextLabel = t.next,
  disabled,
  extra,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t pt-4">
      {onBack && (
        <Button type="button" variant="outline" onClick={onBack}>
          {t.back}
        </Button>
      )}
      <Button type="button" onClick={onNext} disabled={disabled} data-testid="sell-next">
        {nextLabel}
      </Button>
      {extra}
    </div>
  );
}
