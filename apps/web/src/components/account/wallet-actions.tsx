'use client';

import {
  type BankAccountDto,
  BankAccountInputSchema,
  BANKS,
  type MoneyDto,
  type WithdrawalDto,
} from '@mr/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, type FieldErrors, SelectField, toFieldErrors } from '@/components/ui/form-field';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, postJson, sendJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { pesosToMinor } from '@/lib/listing-form';

const t = getDictionary().wallet;

/** Withdrawing the available money, and the bank account it goes to. */
export function WalletActions({
  available,
  account,
}: {
  available: MoneyDto;
  account: BankAccountDto | null;
}) {
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <WithdrawCard available={available} account={account} />
      <BankAccountCard account={account} />
    </div>
  );
}

function WithdrawCard({
  available,
  account,
}: {
  available: MoneyDto;
  account: BankAccountDto | null;
}) {
  const w = t.withdraw;
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WithdrawalDto | null>(null);
  // The same key until the API answers: retrying after a lost answer never withdraws twice.
  const attempt = useRef<{ key: string; amount: string } | null>(null);
  const canWithdraw = BigInt(available.amount) > 0n;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const minor = pesosToMinor(amount);
    if (!minor) {
      setErrors({ amount: w.amountError });
      return;
    }
    if (BigInt(minor) > BigInt(available.amount)) {
      setErrors({ amount: fill(w.tooMuch, { available: formatMoney(available) }) });
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    if (attempt.current?.amount !== minor) {
      attempt.current = { key: crypto.randomUUID(), amount: minor };
    }
    try {
      const withdrawal = await postJson<WithdrawalDto>(
        '/api/v1/wallet/withdrawals',
        { amount: minor },
        { 'idempotency-key': attempt.current.key },
      );
      attempt.current = null;
      setResult(withdrawal);
      setAmount('');
    } catch (caught) {
      // A refusal is an answer too: the next click is a new withdrawal.
      if (caught instanceof ApiError && caught.status < 500) attempt.current = null;
      setError(errorMessage(caught instanceof ApiError ? caught : null));
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <Card data-testid="withdraw">
      <CardHeader>
        <CardTitle className="text-base">{w.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {error && <Alert variant="error">{error}</Alert>}
        {result && (
          <Alert
            variant={
              result.status === 'paid' ? 'success' : result.status === 'rejected' ? 'error' : 'info'
            }
            data-testid="withdraw-result"
          >
            {fill(w[result.status], {
              amount: formatMoney(result.amount),
              bank: result.bank,
              lastFour: result.lastFour,
            })}
          </Alert>
        )}
        {!canWithdraw ? (
          <p className="text-muted-foreground">{w.nothing}</p>
        ) : !account ? (
          <p className="text-muted-foreground">{w.accountFirst}</p>
        ) : (
          <form className="space-y-3" onSubmit={(event) => void submit(event)} noValidate>
            <Field
              name="amount"
              label={w.amount}
              inputMode="numeric"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                setErrors({});
              }}
              errors={errors}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? w.submitting : w.submit}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setAmount((BigInt(available.amount) / 100n).toLocaleString('es-CO'));
                  setErrors({});
                }}
              >
                {w.all}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function BankAccountCard({ account }: { account: BankAccountDto | null }) {
  const a = t.account;
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = BankAccountInputSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!input.success) {
      setErrors(toFieldErrors(input.error.issues, a.errors, getDictionary().errors.generic));
      return;
    }
    setErrors({});
    setError(null);
    setBusy(true);
    try {
      await sendJson('PUT', '/api/v1/wallet/bank-account', input.data);
      setEditing(false);
      router.refresh();
    } catch (caught) {
      setError(errorMessage(caught instanceof ApiError ? caught : null));
    }
    setBusy(false);
  }

  return (
    <Card data-testid="bank-account">
      <CardHeader>
        <CardTitle className="text-base">{a.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {error && <Alert variant="error">{error}</Alert>}
        {editing ? (
          <form className="space-y-3" onSubmit={(event) => void save(event)} noValidate>
            <p className="text-xs text-muted-foreground">{a.simulated}</p>
            <SelectField
              name="bank"
              label={a.bank}
              options={BANKS}
              placeholder={a.bankPlaceholder}
              defaultValue={account?.bank}
              errors={errors}
            />
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 font-medium">{a.type}</legend>
              <div className="flex gap-4">
                {(['savings', 'checking'] as const).map((type) => (
                  <label key={type} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="type"
                      value={type}
                      defaultChecked={(account?.type ?? 'savings') === type}
                      className="accent-primary"
                    />
                    {a.types[type]}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field
              name="number"
              label={a.number}
              inputMode="numeric"
              autoComplete="off"
              errors={errors}
            />
            <Field
              name="holderName"
              label={a.holderName}
              defaultValue={account?.holderName}
              errors={errors}
            />
            <Field
              name="documentNumber"
              label={a.documentNumber}
              inputMode="numeric"
              autoComplete="off"
              errors={errors}
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? a.saving : a.save}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setErrors({});
                }}
              >
                {a.cancel}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {account ? (
              <div>
                <p className="font-medium">
                  {fill(a.summary, {
                    bank: account.bank,
                    type: a.types[account.type],
                    lastFour: account.lastFour,
                  })}
                </p>
                <p className="text-muted-foreground">
                  {fill(a.holder, { name: account.holderName })}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">{a.empty}</p>
            )}
            <Button variant="outline" onClick={() => setEditing(true)}>
              {account ? a.change : a.add}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
