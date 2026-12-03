'use client';

import { SignInSchema, SignUpSchema } from '@mr/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth-client';

type Mode = 'sign-in' | 'sign-up';
type FieldErrors = Partial<Record<'name' | 'email' | 'password', string>>;

/**
 * Sign-in and sign-up share one form. After success the user goes back to `next`
 * (e.g. the checkout they were heading to), never to a page they did not ask for.
 */
export function AuthForm({ mode, next }: { mode: Mode; next: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isSignUp = mode === 'sign-up';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = (isSignUp ? SignUpSchema : SignInSchema).safeParse(values);
    if (!parsed.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        fieldErrors[key] ??= issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setPending(true);
    // The verification link brings the user back to where they were going.
    const callbackURL = next;
    const { error } = isSignUp
      ? await authClient.signUp.email({ ...SignUpSchema.parse(values), callbackURL })
      : await authClient.signIn.email({ ...SignInSchema.parse(values), callbackURL });
    setPending(false);
    if (error) {
      setFormError(
        error.status === 401
          ? 'Wrong email or password.'
          : (error.message ?? 'Something went wrong. Try again.'),
      );
      return;
    }
    router.push(next);
    router.refresh();
  }

  const otherHref = `${isSignUp ? '/login' : '/register'}?next=${encodeURIComponent(next)}`;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert variant="error">{formError}</Alert>}
      {isSignUp && <Field label="Full name" name="name" autoComplete="name" error={errors.name} />}
      <Field label="Email" name="email" type="email" autoComplete="email" error={errors.email} />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete={isSignUp ? 'new-password' : 'current-password'}
        error={errors.password}
        hint={isSignUp ? 'At least 8 characters.' : undefined}
      />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {isSignUp ? 'Already have an account?' : 'New here?'}{' '}
        <Link href={otherHref} className="text-primary hover:underline">
          {isSignUp ? 'Sign in' : 'Create an account'}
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
