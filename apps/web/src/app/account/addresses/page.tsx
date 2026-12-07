import type { AddressListDto } from '@mr/contracts';
import type { Metadata } from 'next';
import { AddressBook } from '@/components/account/address-book';
import { Alert } from '@/components/ui/alert';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

const t = getDictionary().addresses;

export const metadata: Metadata = { title: t.meta };

/** Mirrors the API's MAX_ADDRESSES_PER_USER (the API enforces it; this only hides the button). */
const ADDRESS_LIMIT = 10;

export default async function AddressesPage() {
  const addresses = await apiGet<AddressListDto>('/api/v1/me/addresses');
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {addresses ? (
        <AddressBook addresses={addresses.items} limit={ADDRESS_LIMIT} />
      ) : (
        <Alert variant="error">{t.loadError}</Alert>
      )}
    </div>
  );
}
