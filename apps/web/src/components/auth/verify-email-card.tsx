'use client';

import { MailCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getDictionary } from '@/i18n';
import { authClient } from '@/lib/auth-client';

const t = getDictionary().verifyEmail;

/**
 * Shown at the step that needs a verified e-mail (checkout, seller mode). The link in the
 * e-mail brings the user back to `callbackUrl`.
 */
export function VerifyEmailCard({
  title,
  email,
  callbackUrl,
}: {
  title: string;
  email: string;
  callbackUrl: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function resend() {
    setStatus('sending');
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: callbackUrl });
    setStatus(error ? 'error' : 'sent');
  }

  return (
    <Card data-testid="verify-email-step">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MailCheck className="size-5 text-primary" /> {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>
          {t.sentBefore} <strong>{email}</strong>
          {t.sentAfter}
        </p>
        <p className="text-muted-foreground">
          {t.simulated}{' '}
          <a
            href="http://localhost:8025"
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
          >
            localhost:8025
          </a>
          .
        </p>
        {status === 'sent' && <Alert variant="success">{t.resent}</Alert>}
        {status === 'error' && <Alert variant="error">{t.resendError}</Alert>}
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={resend} disabled={status === 'sending'}>
            {t.resend}
          </Button>
          <Button onClick={() => router.refresh()}>{t.confirmed}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
