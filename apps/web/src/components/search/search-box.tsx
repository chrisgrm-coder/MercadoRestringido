'use client';

import type { SearchSuggestionsDto } from '@mr/contracts';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const DEBOUNCE_MS = 150;
const MIN_CHARS = 2;

export interface SearchBoxCopy {
  placeholder: string;
  label: string;
  button: string;
  suggestions: string;
}

/**
 * The header search with title suggestions while typing. Without JavaScript it is still a
 * plain GET form to /search.
 */
export function SearchBox({
  copy,
  initialQuery = '',
}: {
  copy: SearchBoxCopy;
  initialQuery?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const [text, setText] = useState(initialQuery);
  const [items, setItems] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef(false);

  useEffect(() => {
    const q = text.trim();
    if (!typed.current || q.length < MIN_CHARS) {
      setItems([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/search/suggestions?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return setItems([]);
        const body = (await res.json()) as SearchSuggestionsDto;
        setItems(body.items.map((item) => item.text));
        setActive(-1);
        setOpen(true);
      } catch {
        // aborted by the next keystroke, or the API is down: no suggestions
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const go = (q: string) => {
    setOpen(false);
    setText(q);
    typed.current = false;
    router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
  };

  const showList = open && items.length > 0;

  return (
    <form
      action="/search"
      role="search"
      className="relative flex flex-1 items-center rounded-md bg-card shadow-sm"
      onSubmit={(event) => {
        event.preventDefault();
        go(active >= 0 ? items[active]! : text);
      }}
    >
      <input
        name="q"
        type="search"
        value={text}
        placeholder={copy.placeholder}
        aria-label={copy.label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className="h-10 flex-1 rounded-md bg-transparent px-3 text-sm text-foreground outline-none"
        onChange={(event) => {
          typed.current = true;
          setText(event.target.value);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!showList) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((i) => (i + 1) % items.length);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
          } else if (event.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      <Button
        type="submit"
        variant="ghost"
        size="icon"
        aria-label={copy.button}
        className="text-muted-foreground"
      >
        <Search className="size-4" />
      </Button>
      <ul
        id={listId}
        role="listbox"
        aria-label={copy.suggestions}
        hidden={!showList}
        className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-md bg-card py-1 text-sm text-foreground shadow-lg"
      >
        {items.map((item, i) => (
          <li
            key={item}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className={cn(
              'flex cursor-pointer items-center gap-2 px-3 py-2',
              i === active ? 'bg-muted' : 'hover:bg-muted',
            )}
            // mousedown, not click: it fires before the input's blur closes the list
            onMouseDown={(event) => {
              event.preventDefault();
              go(item);
            }}
          >
            <Search className="size-3 text-muted-foreground" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
    </form>
  );
}
