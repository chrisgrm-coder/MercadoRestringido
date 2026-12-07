import type { CategoryTreeDto } from '@mr/contracts';
import Link from 'next/link';
import { UserMenu } from '@/components/auth/user-menu';
import { SearchBox } from '@/components/search/search-box';
import { getDictionary } from '@/i18n';
import { apiGet, getCurrentUser } from '@/lib/api';

export async function SiteHeader() {
  const t = getDictionary().header;
  const [user, categories] = await Promise.all([
    getCurrentUser(),
    apiGet<CategoryTreeDto>('/api/v1/categories'),
  ]);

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
        </nav>
      </div>
      {categories && (
        <nav
          aria-label={t.categoriesNav}
          className="mx-auto flex max-w-6xl gap-5 px-4 pb-2 text-sm"
        >
          {categories.items.map((category) => (
            <Link
              key={category.id}
              href={`/search?category=${category.id}`}
              className="text-primary-foreground/85 hover:text-primary-foreground hover:underline"
            >
              {category.name}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
