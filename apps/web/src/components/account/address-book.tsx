'use client';

import { type AddressDto, AddressInputSchema } from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { AddressFields } from '@/components/account/address-fields';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { type FieldErrors, toFieldErrors } from '@/components/ui/form-field';
import { SubmitButton } from '@/components/ui/submit-button';
import { errorMessage, getDictionary } from '@/i18n';
import { ApiError, sendJson } from '@/lib/client-api';
import { useKeptValues } from '@/lib/use-kept-values';

const dictionary = getDictionary();
const t = dictionary.addresses;

/** What the form is doing: nothing, adding a new address or editing one. */
type Editing = null | 'new' | AddressDto;

export function AddressBook({ addresses, limit }: { addresses: AddressDto[]; limit: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  function run(action: () => Promise<unknown>) {
    setError(null);
    startTransition(async () => {
      try {
        await action();
        setConfirming(null);
        router.refresh();
      } catch (failure) {
        setError(errorMessage(failure instanceof ApiError ? failure : null));
      }
    });
  }

  return (
    <div className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}
      {editing ? (
        <AddressForm
          address={editing === 'new' ? null : editing}
          onDone={() => {
            setEditing(null);
            router.refresh();
          }}
          onCancel={() => setEditing(null)}
        />
      ) : addresses.length < limit ? (
        <Button onClick={() => setEditing('new')} data-testid="add-address">
          {t.add}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{t.limit}</p>
      )}

      {addresses.length === 0 && !editing && (
        <p className="rounded-xl bg-card p-8 text-center shadow-sm">{t.empty}</p>
      )}
      <ul className="space-y-3">
        {addresses.map((address) => (
          <li key={address.id} data-testid="address-row">
            <Card>
              <CardContent className="flex flex-wrap items-start justify-between gap-4 pt-6">
                <div className="space-y-1 text-sm">
                  <p className="flex items-center gap-2 font-medium">
                    {address.label ?? `${address.streetName} ${address.streetNumber}`}
                    {address.isDefaultShipping && <Badge variant="success">{t.default}</Badge>}
                  </p>
                  <p>
                    {address.streetName} {address.streetNumber}
                    {address.apartment ? `, ${address.apartment}` : ''}
                    {address.references ? ` · ${address.references}` : ''}
                  </p>
                  <p className="text-muted-foreground">
                    {address.city}, {address.state} · {address.contactName} · {address.contactPhone}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {confirming === address.id ? (
                    <>
                      <span className="self-center text-sm">{t.confirmRemove}</span>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() =>
                          run(() => sendJson('DELETE', `/api/v1/me/addresses/${address.id}`))
                        }
                      >
                        {t.confirmYes}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                        {t.cancel}
                      </Button>
                    </>
                  ) : (
                    <>
                      {!address.isDefaultShipping && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            run(() =>
                              sendJson('POST', `/api/v1/me/addresses/${address.id}/default`),
                            )
                          }
                        >
                          {t.makeDefault}
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => setEditing(address)}>
                        {t.edit}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(address.id)}>
                        {t.remove}
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t.pastOrders}</p>
    </div>
  );
}

function AddressForm({
  address,
  onDone,
  onCancel,
}: {
  address: AddressDto | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const kept = useKeptValues();
  const value = (name: string) =>
    kept.value(name) ??
    (address ? (address[name as keyof AddressDto] as string | undefined) : undefined);

  async function submit(formData: FormData) {
    setFormError(null);
    kept.keep(formData);
    const raw = Object.fromEntries([...formData].filter(([, v]) => v !== ''));
    const parsed = AddressInputSchema.safeParse(raw);
    if (!parsed.success) {
      setErrors(
        toFieldErrors(
          parsed.error.issues,
          dictionary.addressForm.errors,
          dictionary.errors.generic,
        ),
      );
      return;
    }
    setErrors({});
    try {
      if (address) await sendJson('PUT', `/api/v1/me/addresses/${address.id}`, parsed.data);
      else await sendJson('POST', '/api/v1/me/addresses', parsed.data);
      onDone();
    } catch (error) {
      setFormError(errorMessage(error instanceof ApiError ? error : null));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{address ? t.editTitle : t.addTitle}</CardTitle>
      </CardHeader>
      <CardContent>
        <form key={kept.key} action={submit} noValidate className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}
          <AddressFields errors={errors} value={value} withLabel />
          <div className="flex gap-3">
            <SubmitButton label={t.save} pendingLabel={t.pending} />
            <Button type="button" variant="outline" onClick={onCancel}>
              {t.cancel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
