import type { WalletDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

const t = getDictionary().wallet;

export const metadata: Metadata = { title: t.meta };

/** "Mi dinero": the seller's balances and movements, straight from the ledger. */
export default async function WalletPage() {
  const wallet = await apiGet<WalletDto>('/api/v1/wallet');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {!wallet ? (
        <Alert variant="error">{t.loadError}</Alert>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardContent className="space-y-1 pt-6">
                <p className="text-sm text-muted-foreground">{t.pending}</p>
                <p className="text-2xl font-semibold" data-testid="wallet-pending">
                  {formatMoney(wallet.pending)}
                </p>
                <p className="text-xs text-muted-foreground">{t.pendingHint}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-1 pt-6">
                <p className="text-sm text-muted-foreground">{t.available}</p>
                <p className="text-2xl font-semibold" data-testid="wallet-available">
                  {formatMoney(wallet.available)}
                </p>
                <p className="text-xs text-muted-foreground">{t.availableHint}</p>
              </CardContent>
            </Card>
          </div>

          <h2 className="text-lg font-semibold">{t.movements}</h2>
          {wallet.movements.length === 0 ? (
            <div className="rounded-xl bg-card p-8 text-center text-sm shadow-sm">{t.empty}</div>
          ) : (
            <ul className="divide-y rounded-xl bg-card shadow-sm" data-testid="wallet-movements">
              {wallet.movements.map((movement) => (
                <li
                  key={movement.id}
                  className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm"
                  data-testid="wallet-movement"
                >
                  <div className="space-y-0.5">
                    <p className="font-medium">
                      {movement.type === 'sale' ? t.sale : t.refund}: {movement.description}
                    </p>
                    <p className="text-muted-foreground">
                      {t.gross} {formatMoney(movement.gross)} · {t.fee} {formatMoney(movement.fee)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(movement.at)} ·{' '}
                      <Link
                        href={`/account/sales/${movement.orderId}`}
                        className="text-primary hover:underline"
                      >
                        {t.seeOrder}
                      </Link>
                    </p>
                  </div>
                  <p
                    className={cn(
                      'font-semibold',
                      movement.net.amount.startsWith('-') ? 'text-destructive' : 'text-success',
                    )}
                  >
                    {formatMoney(movement.net)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
