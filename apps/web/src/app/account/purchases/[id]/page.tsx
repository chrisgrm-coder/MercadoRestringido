import type { OrderDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderDetail } from '@/components/account/order-detail';
import { apiFetch } from '@/lib/api';

export const metadata: Metadata = { title: 'My purchases' };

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
        ← My purchases
      </Link>
      <OrderDetail order={result.data} role="buyer" justPaid={paid === '1'} />
    </div>
  );
}
