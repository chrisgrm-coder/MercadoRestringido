'use client';

import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * A panel that slides in from the right (full width on phones), built on the native modal
 * `<dialog>`: the browser traps focus, makes the page behind it inert, closes it on Esc and
 * gives focus back to whatever opened it.
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  footer,
  children,
  className,
  ...rest
}: {
  open: boolean;
  onClose: () => void;
  /** The heading; it also names the dialog for screen readers. */
  title: ReactNode;
  closeLabel: string;
  /** Stays at the bottom while the body scrolls. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Esc closes the dialog by itself; keep React's state in step.
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        'fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-foreground shadow-xl sm:w-[26rem]',
        'backdrop:bg-black/40 open:flex open:flex-col',
        'motion-safe:open:animate-in motion-safe:open:slide-in-from-right motion-safe:open:duration-200',
        className,
      )}
      {...rest}
    >
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <h2 id={titleId} className="flex items-center gap-2 font-semibold">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">{children}</div>
      {footer && <div className="space-y-2 border-t px-5 py-4">{footer}</div>}
    </dialog>
  );
}
