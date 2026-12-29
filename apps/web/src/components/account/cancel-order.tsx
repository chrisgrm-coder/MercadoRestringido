'use client';

import {
  BUYER_CANCEL_REASONS,
  type CancelReason,
  type MoneyDto,
  SELLER_CANCEL_REASONS,
} from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, postJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';

const c = getDictionary().account.detail.cancel;

/**
 * Either side calls off a paid order that has not shipped: the buyer gets all of it back. Asks
 * for the reason before doing it, since it cannot be undone.
 */
export function CancelOrder({
  orderId,
  total,
  role,
}: {
  orderId: string;
  total: MoneyDto;
  role: 'buyer' | 'seller';
}) {
  const t = c[role];
  const reasons = role === 'buyer' ? BUYER_CANCEL_REASONS : SELLER_CANCEL_REASONS;
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (!reason) {
      setError(c.reasonRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // One key per click; the API cancels and refunds an order once whatever happens.
      await postJson(
        `/api/v1/orders/${orderId}/cancel`,
        { reason },
        { 'idempotency-key': crypto.randomUUID() },
      );
    } catch (caught) {
      setError(errorMessage(caught instanceof ApiError ? caught : null));
      setBusy(false);
    }
    // Also after an error: the other side may have shipped or cancelled it meanwhile.
    router.refresh();
  }

  return (
    <Card data-testid="cancel-order">
      <CardHeader>
        <CardTitle className="text-base">{t.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">{t.intro}</p>
        {error && <Alert variant="error">{error}</Alert>}
        {asking ? (
          <>
            <fieldset className="space-y-2" disabled={busy}>
              <legend className="mb-2 font-medium">{c.reason}</legend>
              {reasons.map((value) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                    className="accent-primary"
                  />
                  {c.reasons[value]}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={busy} onClick={() => void cancel()}>
                {busy ? c.pending : fill(t.confirm, { amount: formatMoney(total) })}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setAsking(false)}>
                {t.keep}
              </Button>
            </div>
          </>
        ) : (
          <Button variant="outline" onClick={() => setAsking(true)}>
            {t.start}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
