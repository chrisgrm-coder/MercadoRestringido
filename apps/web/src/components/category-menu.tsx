'use client';

import type { CategoryDto } from '@mr/contracts';
import { ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface CategoryMenuCopy {
  label: string;
  seeAll: string;
}

/**
 * "Categorías" mega-menu: root categories on the left, the hovered (or focused) root's
 * subcategories on the right. Opens on hover and on click; Escape closes it.
 */
export function CategoryMenu({
  categories,
  copy,
}: {
  categories: CategoryDto[];
  copy: CategoryMenuCopy;
}) {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState(categories[0]?.id);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const active = categories.find((c) => c.id === activeId) ?? categories[0];

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      ref={wrapper}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-1 py-1 text-primary-foreground/85 hover:text-primary-foreground"
      >
        {copy.label}
        <ChevronDown className="size-4" aria-hidden />
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute left-0 top-full z-30 pt-1"
        data-testid="category-menu"
      >
        <div className="flex min-h-72 overflow-hidden rounded-md bg-card text-sm text-foreground shadow-lg">
          <ul className="w-56 border-r py-2">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/search?category=${category.id}`}
                  onMouseEnter={() => setActiveId(category.id)}
                  onFocus={() => setActiveId(category.id)}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex items-center justify-between px-4 py-2',
                    category.id === active?.id ? 'bg-primary text-primary-foreground' : '',
                  )}
                >
                  {category.name}
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          {active && (
            <div className="w-72 space-y-2 p-4">
              <Link
                href={`/search?category=${active.id}`}
                onClick={() => setOpen(false)}
                className="block font-semibold hover:text-primary"
              >
                {active.name}
              </Link>
              <ul className="space-y-1.5">
                {active.children?.map((child) => (
                  <li key={child.id}>
                    <Link
                      href={`/search?category=${child.id}`}
                      onClick={() => setOpen(false)}
                      className="text-muted-foreground hover:text-primary"
                    >
                      {child.name}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href={`/search?category=${active.id}`}
                onClick={() => setOpen(false)}
                className="block pt-2 text-primary hover:underline"
              >
                {copy.seeAll}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
