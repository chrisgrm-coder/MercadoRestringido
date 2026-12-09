'use client';

import type { MoneyDto } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, postJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';

const t = getDictionary().account.detail.refund;

/** The seller cancels a paid sale: the buyer gets the whole order back. Asks once more first. */
export function RefundSale({ orderId, total }: { orderId: string; total: MoneyDto }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refund() {
    setBusy(true);
    setError(null);
    try {
      // One key per click; the API refunds an order once whatever happens.
      await postJson(
        `/api/v1/orders/${orderId}/refund`,
        {},
        {
          'idempotency-key': crypto.randomUUID(),
        },
      );
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught instanceof ApiError ? caught : null));
      setBusy(false);
    }
  }

  return (
    <Card data-testid="refund-sale">
      <CardHeader>
        <CardTitle className="text-base">{t.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">{t.intro}</p>
        {error && <Alert variant="error">{error}</Alert>}
        {confirming ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => void refund()}>
              {busy ? t.pending : fill(t.confirm, { amount: formatMoney(total) })}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
              {t.keep}
            </Button>
          </div>
        ) : (
          <Button variant="outline" onClick={() => setConfirming(true)}>
            {t.start}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
