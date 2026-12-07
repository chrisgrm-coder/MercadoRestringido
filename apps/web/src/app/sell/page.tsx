import type { ProfileDto } from '@mr/contracts';
import { CheckCircle2, Store } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BecomeSellerForm } from '@/components/account/become-seller-form';
import { VerifyEmailCard } from '@/components/auth/verify-email-card';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fill, getDictionary } from '@/i18n';
import { apiGet, getCurrentUser } from '@/lib/api';
import { formatDay } from '@/lib/format';

const t = getDictionary().sell;

export const metadata: Metadata = { title: t.meta };

/**
 * Public "Vender" page. Asks for what is missing at this step only: an account, then a
 * verified e-mail, then the seller terms.
 */
export default async function SellPage() {
  const user = await getCurrentUser();
  const profile = user ? await apiGet<ProfileDto>('/api/v1/me/profile') : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-3">
        <h1 className="flex items-center gap-2 text-3xl font-semibold">
          <Store className="size-7 text-primary" /> {t.title}
        </h1>
        <p className="text-muted-foreground">{t.intro}</p>
        <ul className="space-y-2">
          {t.benefits.map((benefit) => (
            <li key={benefit} className="flex gap-2 text-sm">
              <CheckCircle2 className="size-5 shrink-0 text-success" /> {benefit}
            </li>
          ))}
        </ul>
      </section>

      {!user ? (
        <div className="flex flex-wrap gap-3">
          <Link href="/register?next=/sell" className={buttonVariants({ size: 'lg' })}>
            {t.guestCta}
          </Link>
          <Link
            href="/login?next=/sell"
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
          >
            {t.guestSignIn}
          </Link>
        </div>
      ) : !user.emailVerified ? (
        <VerifyEmailCard title={t.verifyTitle} email={user.email} callbackUrl="/sell" />
      ) : profile?.isSeller ? (
        <Card data-testid="seller-ready">
          <CardHeader>
            <CardTitle>{t.sellerTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {profile.sellerSince && (
              <p>{fill(t.sellerSince, { date: formatDay(profile.sellerSince) })}</p>
            )}
            <div className="flex flex-wrap gap-3">
              <Link href="/sell/new" className={buttonVariants({ size: 'lg' })}>
                {t.publish}
              </Link>
              <Link href="/account/listings" className={buttonVariants({ variant: 'outline' })}>
                {t.goListings}
              </Link>
              <Link href="/account/sales" className={buttonVariants({ variant: 'outline' })}>
                {t.goSales}
              </Link>
              <Link href="/account/questions" className={buttonVariants({ variant: 'outline' })}>
                {t.goQuestions}
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="become-seller">
          <CardHeader>
            <CardTitle>{t.activateTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm">
              {fill(t.activateBody, { nickname: user.nickname ?? user.name })}
            </p>
            <BecomeSellerForm />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
