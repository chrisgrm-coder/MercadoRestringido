import type { CartPackageDto } from '@mr/contracts';
import { Truck } from 'lucide-react';
import { fill, getDictionary } from '@/i18n';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

const t = getDictionary().cart;

/**
 * How far one seller's package is from free shipping (items of one seller ship together, so
 * adding more of theirs gets there). Renders nothing for a package with nothing to ship.
 */
export function FreeShippingProgress({ pkg }: { pkg: CartPackageDto }) {
  const missing = pkg.missingForFreeShipping;
  if (!missing && pkg.subtotal.amount === '0') return null; // nothing to ship

  const threshold = BigInt(pkg.freeShippingFrom.amount);
  const percent = missing
    ? Number((BigInt(pkg.subtotal.amount) * 100n) / (threshold > 0n ? threshold : 1n))
    : 100;
  const seller = pkg.seller.nickname;

  return (
    <div className="space-y-1.5" data-testid="free-shipping-progress">
      <p className={cn('flex items-start gap-2 text-sm', !missing && 'font-medium text-success')}>
        <Truck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {missing
            ? fill(t.freeShippingMissing, { amount: formatMoney(missing), seller })
            : fill(t.freeShippingReached, { seller })}
        </span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn('h-full rounded-full', missing ? 'bg-primary' : 'bg-success')}
          style={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
        />
      </div>
    </div>
  );
}
