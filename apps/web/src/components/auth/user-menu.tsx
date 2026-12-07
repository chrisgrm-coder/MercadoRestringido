'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { getDictionary } from '@/i18n';
import { authClient } from '@/lib/auth-client';

const t = getDictionary().userMenu;

export function UserMenu({ nickname, isSeller }: { nickname: string; isSeller: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [open]);

  async function signOut() {
    await authClient.signOut();
    setOpen(false);
    router.push('/');
    router.refresh();
  }

  return (
    <div className="relative" ref={menu}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="user-menu"
        className="flex items-center gap-1 hover:underline"
      >
        {nickname} <ChevronDown className="size-4" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-2 w-44 overflow-hidden rounded-md bg-card py-1 text-sm text-foreground shadow-lg"
        >
          <Link
            role="menuitem"
            href="/account/purchases"
            className="block px-3 py-2 hover:bg-muted"
          >
            {t.purchases}
          </Link>
          {isSeller ? (
            <>
              <Link
                role="menuitem"
                href="/account/listings"
                className="block px-3 py-2 hover:bg-muted"
              >
                {t.listings}
              </Link>
              <Link
                role="menuitem"
                href="/account/sales"
                className="block px-3 py-2 hover:bg-muted"
              >
                {t.sales}
              </Link>
              <Link
                role="menuitem"
                href="/account/questions"
                className="block px-3 py-2 hover:bg-muted"
              >
                {t.questions}
              </Link>
            </>
          ) : (
            <Link role="menuitem" href="/sell" className="block px-3 py-2 hover:bg-muted">
              {t.sell}
            </Link>
          )}
          <Link role="menuitem" href="/account/profile" className="block px-3 py-2 hover:bg-muted">
            {t.profile}
          </Link>
          <Link
            role="menuitem"
            href="/account/addresses"
            className="block px-3 py-2 hover:bg-muted"
          >
            {t.addresses}
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={signOut}
            className="block w-full px-3 py-2 text-left hover:bg-muted"
          >
            {t.signOut}
          </button>
        </div>
      )}
    </div>
  );
}
