'use client';

import type { ComponentProps } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';

/** A submit button that shows `pendingLabel` while its form's action runs. */
export function SubmitButton({
  label,
  pendingLabel,
  ...props
}: Omit<ComponentProps<typeof Button>, 'type' | 'children'> & {
  label: string;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} {...props}>
      {pending ? pendingLabel : label}
    </Button>
  );
}
