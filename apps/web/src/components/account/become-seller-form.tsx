'use client';

import type { ProfileDto } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { SubmitButton } from '@/components/ui/submit-button';
import { errorMessage, getDictionary } from '@/i18n';
import { ApiError, postJson } from '@/lib/client-api';

const t = getDictionary().sell;

/** Seller terms checkbox + "Empezar a vender" (POST /api/v1/me/seller). */
export function BecomeSellerForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function submit(formData: FormData) {
    if (formData.get('acceptTerms') !== 'on') {
      setError(t.termsRequired);
      return;
    }
    setError(null);
    try {
      await postJson<ProfileDto>('/api/v1/me/seller', { acceptTerms: true });
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure instanceof ApiError ? failure : null));
    }
  }

  return (
    <form action={submit} noValidate className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}
      <label className="flex gap-3 text-sm">
        <input type="checkbox" name="acceptTerms" className="mt-1" />
        <span>{t.terms}</span>
      </label>
      <SubmitButton size="lg" label={t.activate} pendingLabel={t.pending} />
    </form>
  );
}
