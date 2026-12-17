'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorMessage, getDictionary } from '@/i18n';
import { ApiError, downloadFile, postJson } from '@/lib/client-api';

const t = getDictionary().shipment.actions;

/** The seller's two steps: print the label, then hand the package over. */
export function ShipmentActions({ shipmentId, printed }: { shipmentId: string; printed: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'label' | 'dispatch' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: 'label' | 'dispatch', request: () => Promise<unknown>) {
    setBusy(action);
    setError(null);
    try {
      await request();
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught instanceof ApiError ? caught : null));
    } finally {
      setBusy(null);
    }
  }

  const path = `/api/v1/shipments/${shipmentId}`;
  return (
    <div className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm">
      <p>{printed ? t.dispatchHint : t.labelHint}</p>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        {printed && (
          <Button
            disabled={busy !== null}
            onClick={() => void run('dispatch', () => postJson(`${path}/dispatch`, {}))}
          >
            {busy === 'dispatch' ? t.dispatching : t.dispatch}
          </Button>
        )}
        <Button
          variant={printed ? 'outline' : 'default'}
          disabled={busy !== null}
          onClick={() => void run('label', () => downloadFile(`${path}/label`))}
        >
          {busy === 'label' ? t.printing : printed ? t.printAgain : t.print}
        </Button>
      </div>
    </div>
  );
}
