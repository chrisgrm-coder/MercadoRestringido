'use client';

import { type ProfileDto, UpdateProfileSchema } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Field, type FieldErrors, toFieldErrors } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/ui/submit-button';
import { errorMessage, getDictionary } from '@/i18n';
import { ApiError, sendJson } from '@/lib/client-api';
import { useKeptValues } from '@/lib/use-kept-values';

const dictionary = getDictionary();
const t = dictionary.profile;

export function ProfileForm({ profile }: { profile: ProfileDto }) {
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const kept = useKeptValues();
  const value = (name: 'name' | 'nickname' | 'phone') =>
    kept.value(name) ?? profile[name] ?? undefined;

  async function submit(formData: FormData) {
    setMessage(null);
    const phone = String(formData.get('phone') ?? '').trim();
    const parsed = UpdateProfileSchema.safeParse({
      name: formData.get('name'),
      nickname: formData.get('nickname'),
      phone: phone === '' ? null : phone,
    });
    kept.keep(formData);
    if (!parsed.success) {
      setErrors(toFieldErrors(parsed.error.issues, t.errors, dictionary.errors.generic));
      return;
    }
    setErrors({});
    try {
      await sendJson<ProfileDto>('PATCH', '/api/v1/me/profile', parsed.data);
      setMessage({ kind: 'success', text: t.saved });
      router.refresh(); // the header shows the new nickname
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      if (apiError?.code === 'nickname_taken') {
        setErrors({ nickname: errorMessage(apiError) });
      } else {
        setMessage({ kind: 'error', text: errorMessage(apiError) });
      }
    }
  }

  return (
    <form key={kept.key} action={submit} noValidate className="space-y-4">
      {message && (
        <Alert variant={message.kind} data-testid="profile-message">
          {message.text}
        </Alert>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="email">{t.email}</Label>
        <Input id="email" value={profile.email} readOnly disabled aria-describedby="email-hint" />
        <p id="email-hint" className="text-xs text-muted-foreground">
          {t.emailHint}
        </p>
      </div>
      <Field
        name="name"
        label={t.name}
        defaultValue={value('name')}
        autoComplete="name"
        errors={errors}
      />
      <Field
        name="nickname"
        label={t.nickname}
        defaultValue={value('nickname')}
        autoComplete="off"
        className="uppercase"
        hint={t.nicknameHint}
        errors={errors}
      />
      <Field
        name="phone"
        label={t.phone}
        type="tel"
        defaultValue={value('phone')}
        autoComplete="tel"
        hint={t.phoneHint}
        errors={errors}
      />
      <SubmitButton label={t.save} pendingLabel={t.pending} />
    </form>
  );
}
