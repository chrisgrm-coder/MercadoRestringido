'use client';

import { SignInSchema, SignUpSchema } from '@mr/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/ui/submit-button';
import { errorMessage, getDictionary } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { useKeptValues } from '@/lib/use-kept-values';

const t = getDictionary().auth;

type Mode = 'sign-in' | 'sign-up';
type FieldErrors = Partial<Record<'name' | 'email' | 'password', string>>;

/**
 * Sign-in and sign-up share one form. After success the user goes back to `next`
 * (e.g. the checkout they were heading to), never to a page they did not ask for.
 */
export function AuthForm({ mode, next }: { mode: Mode; next: string }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const kept = useKeptValues();
  const isSignUp = mode === 'sign-up';

  // A form action, so a submit before hydration never puts the password in the URL.
  async function submit(formData: FormData) {
    setFormError(null);
    const values = Object.fromEntries(formData);
    const parsed = (isSignUp ? SignUpSchema : SignInSchema).safeParse(values);
    if (!parsed.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        fieldErrors[key] ??= t.fieldErrors[key];
      }
      setErrors(fieldErrors);
      kept.keep(formData, ['password']);
      return;
    }
    setErrors({});
    // The verification link brings the user back to where they were going.
    const callbackURL = next;
    const { error } = isSignUp
      ? await authClient.signUp.email({ ...SignUpSchema.parse(values), callbackURL })
      : await authClient.signIn.email({ ...SignInSchema.parse(values), callbackURL });
    if (error) {
      setFormError(errorMessage(error));
      kept.keep(formData, ['password']);
      return;
    }
    // A full load: the session changed, so every server component (header too) must render
    // again. router.push + router.refresh raced: the refresh could cancel the push.
    window.location.assign(next);
  }

  const otherHref = `${isSignUp ? '/login' : '/register'}?next=${encodeURIComponent(next)}`;

  return (
    <form key={kept.key} action={submit} noValidate className="space-y-4">
      {formError && <Alert variant="error">{formError}</Alert>}
      {isSignUp && (
        <Field
          label={t.fullName}
          name="name"
          autoComplete="name"
          error={errors.name}
          defaultValue={kept.value('name')}
        />
      )}
      <Field
        label={t.email}
        name="email"
        type="email"
        autoComplete="email"
        error={errors.email}
        defaultValue={kept.value('email')}
      />
      <Field
        label={t.password}
        name="password"
        type="password"
        autoComplete={isSignUp ? 'new-password' : 'current-password'}
        error={errors.password}
        hint={isSignUp ? t.passwordHint : undefined}
      />
      <SubmitButton
        size="lg"
        className="w-full"
        label={isSignUp ? t.submitSignUp : t.submitSignIn}
        pendingLabel={t.pending}
      />
      <p className="text-center text-sm text-muted-foreground">
        {isSignUp ? t.haveAccount : t.newHere}{' '}
        <Link href={otherHref} className="text-primary hover:underline">
          {isSignUp ? t.toSignIn : t.toSignUp}
        </Link>
      </p>
    </form>
  );
}

function Field({
  label,
  name,
  error,
  hint,
  ...input
}: {
  label: string;
  name: string;
  error?: string | undefined;
  hint?: string | undefined;
  type?: string;
  autoComplete?: string;
  defaultValue?: string | undefined;
}) {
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
