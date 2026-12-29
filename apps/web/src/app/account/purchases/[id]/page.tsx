import type { OrderDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderDetail } from '@/components/account/order-detail';
import { OrderMessages } from '@/components/account/order-messages';
import { getDictionary } from '@/i18n';
import { apiFetch } from '@/lib/api';

const t = getDictionary().account;

export const metadata: Metadata = { title: t.purchases };

export default async function PurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const [{ id }, { paid }] = await Promise.all([params, searchParams]);
  const result = await apiFetch<OrderDto>(`/api/v1/orders/${encodeURIComponent(id)}`);
  if (!result.ok) notFound();
  return (
    <div className="space-y-4">
      <Link href="/account/purchases" className="text-sm text-primary hover:underline">
        {t.backToPurchases}
      </Link>
      <OrderDetail order={result.data} role="buyer" justPaid={paid === '1'} />
      <OrderMessages order={result.data} role="buyer" />
    </div>
  );
}
