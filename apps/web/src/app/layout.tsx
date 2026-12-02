import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/site-header';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'MercadoRestringido', template: '%s · MercadoRestringido' },
  description:
    'An educational, fully simulated marketplace. No real payments, shipments or emails.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <SiteHeader />
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 py-8 text-xs text-muted-foreground">
          MercadoRestringido is a learning project. All payments, shipments and emails are
          simulated.
        </footer>
      </body>
    </html>
  );
}
