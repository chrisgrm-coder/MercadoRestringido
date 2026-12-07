import type { CategoryTreeDto } from '@mr/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { fill, getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h2 className="font-medium text-foreground">{title}</h2>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

function Item({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className="hover:text-foreground hover:underline">
        {children}
      </Link>
    </li>
  );
}

export async function SiteFooter() {
  const dictionary = getDictionary();
  const t = dictionary.footer;
  const account = dictionary.userMenu;
  const categories = await apiGet<CategoryTreeDto>('/api/v1/categories');

  return (
    <footer className="mt-12 border-t bg-card text-sm text-muted-foreground">
      <nav
        aria-label={t.nav}
        className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.4fr_1fr_1fr]"
      >
        <div className="space-y-3">
          <p className="text-lg font-bold tracking-tight text-foreground">
            Mercado<span className="text-primary">Restringido</span>
          </p>
          <p>{t.about}</p>
        </div>
        <Column title={t.shop}>
          <Item href="/search">{t.allProducts}</Item>
          <Item href="/search?discount=1">{t.deals}</Item>
          <Item href="/search?shipping=free">{t.freeShipping}</Item>
        </Column>
        <Column title={t.categories}>
          {categories?.items.map((category) => (
            <Item key={category.id} href={`/search?category=${category.id}`}>
              {category.name}
            </Item>
          ))}
        </Column>
        <Column title={t.account}>
          <Item href="/account/purchases">{account.purchases}</Item>
          <Item href="/account/sales">{account.sales}</Item>
          <Item href="/account/questions">{account.questions}</Item>
        </Column>
        <Column title={t.project}>
          <Item href="/status">{t.status}</Item>
          <li>{t.simulated}</li>
        </Column>
      </nav>
      <div className="border-t">
        <div className="mx-auto max-w-6xl space-y-1 px-4 py-4 text-xs">
          <p>{dictionary.meta.footer}</p>
          {/* The real year, not the simulated clock: this is the site's copyright line. */}
          <p>{fill(t.copyright, { year: new Date().getFullYear() })}</p>
        </div>
      </div>
    </footer>
  );
}
