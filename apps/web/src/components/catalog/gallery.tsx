'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export function Gallery({ pictures, title }: { pictures: string[]; title: string }) {
  const [selected, setSelected] = useState(0);
  const current = pictures[selected];

  return (
    <div className="flex gap-3">
      {pictures.length > 1 && (
        <ul className="flex flex-col gap-2" aria-label="Pictures">
          {pictures.map((url, index) => (
            <li key={url}>
              <button
                type="button"
                onMouseEnter={() => setSelected(index)}
                onClick={() => setSelected(index)}
                aria-label={`Show picture ${index + 1}`}
                aria-pressed={index === selected}
                className={cn(
                  'size-14 overflow-hidden rounded-md border-2',
                  index === selected ? 'border-primary' : 'border-transparent',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- local SVG files */}
                <img src={url} alt="" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex aspect-square flex-1 items-center justify-center overflow-hidden rounded-lg bg-muted">
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element -- local SVG files
          <img src={current} alt={title} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-sm text-muted-foreground">No pictures</span>
        )}
      </div>
    </div>
  );
}
