'use client';

import Link from 'next/link';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { getDictionary } from '@/i18n';
import { cn } from '@/lib/utils';

const t = getDictionary().accountNav;

/** Side navigation of "Mi cuenta"; selling links appear once seller mode is on. */
export function AccountNav({ isSeller }: { isSeller: boolean }) {
  const pathname = usePathname();
  const item = (href: string, label: string) => {
    const current = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={current ? 'page' : undefined}
          className={cn(
            'block rounded-md px-3 py-1.5 text-sm hover:bg-muted',
            current && 'bg-muted font-medium text-primary',
          )}
        >
          {label}
        </Link>
      </li>
    );
  };
  const group = (title: string, items: ReactNode[]) => (
    <div className="space-y-1">
      <p className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <ul>{items}</ul>
    </div>
  );

  return (
    <nav aria-label={t.label} className="space-y-4 rounded-xl bg-card p-3 shadow-sm">
      {group(t.buying, [item('/account/purchases', t.purchases)])}
      {group(
        t.selling,
        isSeller
          ? [
              item('/account/listings', t.listings),
              item('/account/sales', t.sales),
              item('/account/wallet', t.wallet),
              item('/account/questions', t.questions),
            ]
          : [item('/sell', t.startSelling)],
      )}
      {group(t.account, [
        item('/account/profile', t.profile),
        item('/account/addresses', t.addresses),
        item('/account/notifications', t.notifications),
      ])}
    </nav>
  );
}
