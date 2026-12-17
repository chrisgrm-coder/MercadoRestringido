import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Field name -> message shown under that field. */
export type FieldErrors = Record<string, string>;

/** A labelled input with its error message, wired up for screen readers. */
export function Field({
  name,
  label,
  errors,
  hint,
  ...input
}: Omit<ComponentProps<typeof Input>, 'name' | 'id'> & {
  name: string;
  label: string;
  errors: FieldErrors;
  hint?: string;
}) {
  const error = errors[name];
  const describedBy = error ? `${name}-error` : hint ? `${name}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      />
      {error ? (
        <p id={`${name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${name}-hint`} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** A labelled <select>, starting on an empty option that asks to choose. */
export function SelectField({
  name,
  label,
  errors,
  options,
  placeholder,
  defaultValue,
}: {
  name: string;
  label: string;
  errors: FieldErrors;
  options: readonly string[];
  placeholder: string;
  defaultValue?: string | undefined;
}) {
  const error = errors[name];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <select
        id={name}
        name={name}
        // A value that is not an option (saved before the list existed) must be chosen again.
        defaultValue={defaultValue && options.includes(defaultValue) ? defaultValue : ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive"
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Zod issues -> one message per field. Messages come from the dictionary (`messages`), not
 * from the English Zod schemas; `fallback` covers fields the dictionary does not name.
 */
export function toFieldErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
  messages: Record<string, string>,
  fallback: string,
): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? 'form');
    errors[key] ??= messages[key] ?? fallback;
  }
  return errors;
}
