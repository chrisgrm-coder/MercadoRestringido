import type { WalletDto, WalletMovementDto } from '@mr/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { WalletActions } from '@/components/account/wallet-actions';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { fill, getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';
import { formatDate, formatMoney, formatWeekday } from '@/lib/format';
import { cn } from '@/lib/utils';

const t = getDictionary().wallet;

export const metadata: Metadata = { title: t.meta };

/** "Mi dinero": balances and movements straight from the ledger, and withdrawals. */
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
            <Balance
              label={t.available}
              hint={t.availableHint}
              amount={formatMoney(wallet.available)}
              testId="wallet-available"
            />
            <Balance
              label={t.pending}
              hint={fill(t.pendingHint, { days: wallet.releaseDays })}
              amount={formatMoney(wallet.pending)}
              testId="wallet-pending"
            />
          </div>

          <WalletActions available={wallet.available} account={wallet.bankAccount} />

          {wallet.upcoming.length > 0 && (
            <Section title={t.upcoming} testId="wallet-upcoming">
              {wallet.upcoming.map((release) => (
                <Row key={release.orderId} amount={formatMoney(release.amount)}>
                  <p className="font-medium">{release.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {fill(t.upcomingOn, { day: formatWeekday(release.releaseAt) })} ·{' '}
                    <OrderLink orderId={release.orderId} />
                  </p>
                </Row>
              ))}
            </Section>
          )}

          {wallet.withdrawals.length > 0 && (
            <Section title={t.withdrawals} testId="wallet-withdrawals">
              {wallet.withdrawals.map((withdrawal) => (
                <Row key={withdrawal.id} amount={formatMoney(withdrawal.amount)}>
                  <p className="font-medium">
                    {withdrawal.bank} ••{withdrawal.lastFour}{' '}
                    <Badge variant={WITHDRAWAL_BADGE[withdrawal.status]}>
                      {t.withdrawalStatus[withdrawal.status]}
                    </Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(withdrawal.createdAt)}
                  </p>
                </Row>
              ))}
            </Section>
          )}

          {wallet.movements.length === 0 ? (
            <>
              <h2 className="text-lg font-semibold">{t.movements}</h2>
              <div className="rounded-xl bg-card p-8 text-center text-sm shadow-sm">{t.empty}</div>
            </>
          ) : (
            <Section title={t.movements} testId="wallet-movements">
              {wallet.movements.map((movement) => (
                <Movement key={movement.id} movement={movement} />
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  );
}

const WITHDRAWAL_BADGE = {
  processing: 'warning',
  paid: 'success',
  rejected: 'danger',
} as const;

function Balance({
  label,
  hint,
  amount,
  testId,
}: {
  label: string;
  hint: string;
  amount: string;
  testId: string;
}) {
  return (
    <Card>
      <CardContent className="space-y-1 pt-6">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold" data-testid={testId}>
          {amount}
        </p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function Section({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="divide-y rounded-xl bg-card shadow-sm" data-testid={testId}>
        {children}
      </ul>
    </section>
  );
}

function Row({
  amount,
  className,
  testId,
  children,
}: {
  amount: string;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <li
      className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm"
      data-testid={testId}
    >
      <div className="space-y-0.5">{children}</div>
      <p className={cn('font-semibold', className)}>{amount}</p>
    </li>
  );
}

function OrderLink({ orderId }: { orderId: string }) {
  return (
    <Link href={`/account/sales/${orderId}`} className="text-primary hover:underline">
      {t.seeOrder}
    </Link>
  );
}

function Movement({ movement }: { movement: WalletMovementDto }) {
  const { breakdown } = movement;
  return (
    <Row
      amount={formatMoney(movement.net)}
      className={movement.net.amount.startsWith('-') ? 'text-destructive' : 'text-success'}
      testId="wallet-movement"
    >
      <p className="font-medium">
        {t.types[movement.type]}: {movement.description}
      </p>
      {breakdown && (
        <p className="text-muted-foreground">
          {t.gross} {formatMoney(breakdown.gross)} · {t.fee} {formatMoney(breakdown.fee)}
          {breakdown.shipping.amount !== '0' &&
            ` · ${t.shipping} ${formatMoney(breakdown.shipping)}`}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {formatDate(movement.at)}
        {movement.orderId && (
          <>
            {' '}
            · <OrderLink orderId={movement.orderId} />
          </>
        )}
      </p>
    </Row>
  );
}
