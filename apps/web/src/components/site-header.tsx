import type { CategoryTreeDto } from '@mr/contracts';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { UserMenu } from '@/components/auth/user-menu';
import { Button } from '@/components/ui/button';
import { apiGet, getCurrentUser } from '@/lib/api';

export async function SiteHeader() {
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
        <form
          action="/search"
          role="search"
          className="flex flex-1 items-center rounded-md bg-card shadow-sm"
        >
          <input
            name="q"
            type="search"
            placeholder="Search products…"
            aria-label="Search products"
            className="h-10 flex-1 rounded-md bg-transparent px-3 text-sm text-foreground outline-none"
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            aria-label="Search"
            className="text-muted-foreground"
          >
            <Search className="size-4" />
          </Button>
        </form>
        <nav className="flex items-center gap-4 text-sm" aria-label="Account">
          {user ? (
            <UserMenu
              nickname={user.nickname ?? user.name}
              isSeller={user.roles.includes('seller')}
            />
          ) : (
            <>
              <Link href="/register" className="hover:underline">
                Create account
              </Link>
              <Link href="/login" className="hover:underline">
                Sign in
              </Link>
            </>
          )}
        </nav>
      </div>
      {categories && (
        <nav aria-label="Categories" className="mx-auto flex max-w-6xl gap-5 px-4 pb-2 text-sm">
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
