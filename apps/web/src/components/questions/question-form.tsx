'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorMessage, getDictionary } from '@/i18n';
import { ApiError, postJson } from '@/lib/client-api';

const t = getDictionary().questions;
const MIN_LENGTH = 5;

/**
 * Posts a question or an answer. Guests are sent to sign in only when they submit (auth on
 * demand) and come back to `returnTo`.
 */
export function QuestionForm({
  endpoint,
  returnTo,
  label,
  placeholder,
  submitLabel,
  successMessage,
}: {
  endpoint: string;
  returnTo: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  successMessage?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // Uncontrolled on purpose: text typed before hydration is kept and read on submit.
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get('text') ?? '');
    if (text.trim().length < MIN_LENGTH) return setError(t.tooShort);
    setPending(true);
    setError(null);
    try {
      await postJson(endpoint, { text: text.trim() });
      form.reset();
      setSent(true);
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        router.push(`/login?next=${encodeURIComponent(returnTo)}`);
        return;
      }
      setError(errorMessage(cause instanceof ApiError ? cause : null));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label className="sr-only" htmlFor={`${endpoint}-text`}>
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <textarea
          id={`${endpoint}-text`}
          name="text"
          onChange={() => setSent(false)}
          placeholder={placeholder}
          maxLength={500}
          rows={2}
          className="min-h-10 flex-1 rounded-md border bg-card px-3 py-2 text-sm"
        />
        <Button type="submit" disabled={pending}>
          {pending ? t.pending : submitLabel}
        </Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {sent && successMessage && <Alert variant="success">{successMessage}</Alert>}
    </form>
  );
}
