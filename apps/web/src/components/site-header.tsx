import { MapPin, Search, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function SiteHeader() {
  return (
    <header className="bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link href="/" className="text-lg font-bold tracking-tight">
          Mercado<span className="text-accent">Restringido</span>
        </Link>
        <form action="/search" className="flex flex-1 items-center rounded-md bg-card shadow-sm">
          <input
            name="q"
            type="search"
            placeholder="Search products, brands and more…"
            aria-label="Search"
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
        <nav className="flex items-center gap-4 text-sm">
          <span className="hidden items-center gap-1 md:flex">
            <MapPin className="size-4" /> Ship to…
          </span>
          <Link href="/login" className="hover:underline">
            Sign in
          </Link>
          <Link href="/cart" aria-label="Cart">
            <ShoppingCart className="size-5" />
          </Link>
        </nav>
      </div>
    </header>
  );
}
