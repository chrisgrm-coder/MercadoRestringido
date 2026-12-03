import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/auth/auth-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getDictionary } from '@/i18n';
import { getCurrentUser } from '@/lib/api';
import { safeNext } from '@/lib/format';

const t = getDictionary().auth;

export const metadata: Metadata = { title: t.metaSignIn };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>{t.signInTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <AuthForm mode="sign-in" next={next} />
        </CardContent>
      </Card>
    </div>
  );
}
