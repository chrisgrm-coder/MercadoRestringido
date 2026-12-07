import type { ProfileDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProfileForm } from '@/components/account/profile-form';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { fill, getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';
import { formatDay } from '@/lib/format';

const t = getDictionary().profile;

export const metadata: Metadata = { title: t.meta };

export default async function ProfilePage() {
  const profile = await apiGet<ProfileDto>('/api/v1/me/profile');
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {!profile ? (
        <Alert variant="error">{t.loadError}</Alert>
      ) : (
        <>
          <Card>
            <CardContent className="pt-6">
              <ProfileForm profile={profile} />
            </CardContent>
          </Card>
          <p className="text-sm text-muted-foreground" data-testid="seller-status">
            {profile.sellerSince ? (
              fill(t.sellerSince, { date: formatDay(profile.sellerSince) })
            ) : (
              <>
                {t.notSeller}{' '}
                <Link href="/sell" className="text-primary hover:underline">
                  {t.startSelling}
                </Link>
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}
