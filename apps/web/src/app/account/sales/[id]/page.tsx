import type { OrderDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderDetail } from '@/components/account/order-detail';
import { OrderMessages } from '@/components/account/order-messages';
import { getDictionary } from '@/i18n';
import { apiFetch } from '@/lib/api';

const t = getDictionary().account;

export const metadata: Metadata = { title: t.sales };

export default async function SalePage({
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
      <Link href="/account/sales" className="text-sm text-primary hover:underline">
        {t.backToSales}
      </Link>
      <OrderDetail order={result.data} role="seller" justPaid={paid === '1'} />
      <OrderMessages order={result.data} role="seller" />
    </div>
  );
}
