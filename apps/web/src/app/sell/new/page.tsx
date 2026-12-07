import type { CategoryTreeDto, ProfileDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ListingWizard } from '@/components/sell/listing-wizard';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet, getCurrentUser } from '@/lib/api';

const t = getDictionary().sellForm;

export const metadata: Metadata = { title: t.meta };

/** The listing wizard. Guests sign in first; buyers turn seller mode on at /sell. */
export default async function NewListingPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/sell/new');
  const [profile, categories] = await Promise.all([
    apiGet<ProfileDto>('/api/v1/me/profile'),
    apiGet<CategoryTreeDto>('/api/v1/categories'),
  ]);
  if (!user.emailVerified || !profile?.isSeller) redirect('/sell');

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {categories ? (
        <ListingWizard categories={categories.items} />
      ) : (
        <Alert variant="error">{getDictionary().errors.generic}</Alert>
      )}
    </div>
  );
}
