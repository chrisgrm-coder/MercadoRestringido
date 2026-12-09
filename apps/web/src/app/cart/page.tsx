import type { CartDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CartView } from '@/components/cart/cart-view';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

const t = getDictionary().cart;

export const metadata: Metadata = { title: t.metaTitle };

/** The shopping cart. Public: a guest's cart lives behind a cookie until they sign in. */
export default async function CartPage() {
  const cart = await apiGet<CartDto>('/api/v1/cart');

  if (!cart || cart.packages.length === 0) {
    return (
      <div className="mx-auto max-w-xl space-y-3 py-12 text-center" data-testid="cart-empty">
        <h1 className="text-2xl font-semibold">{t.emptyTitle}</h1>
        <p className="text-muted-foreground">{t.emptyBody}</p>
        <Link href="/" className="inline-block font-medium text-primary hover:underline">
          {t.emptyCta}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      <CartView cart={cart} />
    </div>
  );
}
