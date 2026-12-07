'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { SubmitButton } from '@/components/ui/submit-button';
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
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // React resets the form after every action; a failed one puts the text back.
  const [draft, setDraft] = useState({ text: '', version: 0 });

  /**
   * A form action rather than onSubmit: a click before hydration is held and replayed by
   * React instead of submitting the page natively. The textarea is uncontrolled so text
   * typed before hydration is kept.
   */
  async function submit(formData: FormData) {
    const text = String(formData.get('text') ?? '').trim();
    const keep = () => setDraft((d) => ({ text, version: d.version + 1 }));
    setSent(false);
    if (text.length < MIN_LENGTH) {
      keep();
      return setError(t.tooShort);
    }
    setError(null);
    try {
      await postJson(endpoint, { text });
      setDraft((d) => ({ text: '', version: d.version + 1 }));
      setSent(true);
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        router.push(`/login?next=${encodeURIComponent(returnTo)}`);
        return;
      }
      keep();
      setError(errorMessage(cause instanceof ApiError ? cause : null));
    }
  }

  return (
    <form action={submit} className="space-y-2">
      <label className="sr-only" htmlFor={`${endpoint}-text`}>
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <textarea
          id={`${endpoint}-text`}
          key={draft.version}
          name="text"
          defaultValue={draft.text}
          onChange={() => setSent(false)}
          placeholder={placeholder}
          maxLength={500}
          rows={2}
          className="min-h-10 flex-1 rounded-md border bg-card px-3 py-2 text-sm"
        />
        <SubmitButton label={submitLabel} pendingLabel={t.pending} />
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {sent && successMessage && <Alert variant="success">{successMessage}</Alert>}
    </form>
  );
}
