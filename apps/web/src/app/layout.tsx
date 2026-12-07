import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import './globals.css';

const t = getDictionary();

export const metadata: Metadata = {
  title: { default: 'MercadoRestringido', template: '%s · MercadoRestringido' },
  description: t.meta.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={DEFAULT_LOCALE}>
      <body className="min-h-screen">
        <SiteHeader />
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
