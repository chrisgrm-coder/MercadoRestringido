import type { CartCountDto, CategoryTreeDto, UnreadNotificationsDto } from '@mr/contracts';
import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { UserMenu } from '@/components/auth/user-menu';
import { CategoryMenu } from '@/components/category-menu';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { SearchBox } from '@/components/search/search-box';
import { fill, getDictionary } from '@/i18n';
import { apiGet, getCurrentUser } from '@/lib/api';

/** Shortcuts next to the mega-menu: searches every shopper uses. */
const QUICK_LINKS = [
  { href: '/search?discount=1', label: 'deals' },
  { href: '/search?shipping=free', label: 'freeShipping' },
  { href: '/search?sort=newest', label: 'newest' },
] as const;

export async function SiteHeader() {
  const t = getDictionary().header;
  // Guests get no bell: their unread count comes back as null (401).
  const [user, categories, cart, notifications] = await Promise.all([
    getCurrentUser(),
    apiGet<CategoryTreeDto>('/api/v1/categories'),
    apiGet<CartCountDto>('/api/v1/cart/count'),
    apiGet<UnreadNotificationsDto>('/api/v1/notifications/unread'),
  ]);
  const cartCount = cart?.count ?? 0;

  return (
    <header className="bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link href="/" className="text-lg font-bold tracking-tight">
          Mercado<span className="text-accent">Restringido</span>
        </Link>
        <SearchBox
          copy={{
            placeholder: t.searchPlaceholder,
            label: t.searchLabel,
            button: t.searchButton,
            suggestions: getDictionary().search.suggestions,
          }}
        />
        <nav className="flex items-center gap-4 text-sm" aria-label={t.accountNav}>
          <Link href="/sell" className="hover:underline">
            {t.sell}
          </Link>
          {user ? (
            <UserMenu
              nickname={user.nickname ?? user.name}
              isSeller={user.roles.includes('seller')}
            />
          ) : (
            <>
              <Link href="/register" className="hover:underline">
                {t.createAccount}
              </Link>
              <Link href="/login" className="hover:underline">
                {t.signIn}
              </Link>
            </>
          )}
          {user && <NotificationBell initialUnread={notifications?.unread ?? 0} />}
          <Link
            href="/cart"
            className="relative inline-flex items-center hover:opacity-90"
            aria-label={cartCount > 0 ? fill(t.cartWithCount, { count: cartCount }) : t.cart}
            data-testid="cart-link"
          >
            <ShoppingCart className="size-5" aria-hidden />
            {cartCount > 0 && (
              <span
                className="absolute -top-2 -right-2.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 font-semibold text-accent-foreground"
                data-testid="cart-count"
              >
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Link>
        </nav>
      </div>
      <nav
        aria-label={t.categoriesNav}
        className="mx-auto flex max-w-6xl items-center gap-5 px-4 pb-2 text-sm"
      >
        {categories && categories.items.length > 0 && (
          <CategoryMenu
            categories={categories.items}
            copy={{ label: t.categoriesNav, seeAll: t.seeAllCategory }}
          />
        )}
        {QUICK_LINKS.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="text-primary-foreground/85 hover:text-primary-foreground hover:underline"
          >
            {t.quickLinks[label]}
          </Link>
        ))}
      </nav>
    </header>
  );
}
