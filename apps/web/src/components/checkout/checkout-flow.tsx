'use client';

import {
  type AddressDto,
  type AddressInput,
  AddressInputSchema,
  type CheckoutQuoteDto,
  type OrderDto,
  type PaymentResultDto,
  PayOrderSchema,
} from '@mr/contracts';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/ui/submit-button';
import { authClient } from '@/lib/auth-client';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, postJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { useKeptValues } from '@/lib/use-kept-values';

type Step = 'address' | 'payment';
type Errors = Record<string, string>;

const t = getDictionary().checkout;

/** Field-level messages come from the dictionary, not from the (English) Zod schemas. */
const FIELD_ERRORS: Record<string, string> = { ...t.address.errors, ...t.payment.errors };

interface Props {
  quote: CheckoutQuoteDto;
  email: string;
  emailVerified: boolean;
  addresses: AddressDto[];
  checkoutUrl: string;
}

export function CheckoutFlow({ quote, email, emailVerified, addresses, checkoutUrl }: Props) {
  const [step, setStep] = useState<Step>('address');
  const [order, setOrder] = useState<OrderDto | null>(null);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        {!emailVerified ? (
          <VerifyEmailStep email={email} checkoutUrl={checkoutUrl} />
        ) : step === 'address' || !order ? (
          <AddressStep
            quote={quote}
            addresses={addresses}
            onPlaced={(placed) => {
              setOrder(placed);
              setStep('payment');
            }}
          />
        ) : (
          <PaymentStep order={order} />
        )}
      </div>
      <OrderSummary quote={quote} />
    </div>
  );
}

function VerifyEmailStep({ email, checkoutUrl }: { email: string; checkoutUrl: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function resend() {
    setStatus('sending');
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: checkoutUrl });
    setStatus(error ? 'error' : 'sent');
  }

  return (
    <Card data-testid="verify-email-step">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MailCheck className="size-5 text-primary" /> {t.verify.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>
          {t.verify.sentBefore} <strong>{email}</strong>
          {t.verify.sentAfter}
        </p>
        <p className="text-muted-foreground">
          {t.verify.simulated}{' '}
          <a
            href="http://localhost:8025"
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
          >
            localhost:8025
          </a>
          .
        </p>
        {status === 'sent' && <Alert variant="success">{t.verify.resent}</Alert>}
        {status === 'error' && <Alert variant="error">{t.verify.resendError}</Alert>}
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={resend} disabled={status === 'sending'}>
            {t.verify.resend}
          </Button>
          <Button onClick={() => router.refresh()}>{t.verify.confirmed}</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function AddressStep({
  quote,
  addresses,
  onPlaced,
}: {
  quote: CheckoutQuoteDto;
  addresses: AddressDto[];
  onPlaced: (order: OrderDto) => void;
}) {
  const [selected, setSelected] = useState<string>(addresses[0]?.id ?? 'new');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const kept = useKeptValues();

  // Form actions (not onSubmit): a submit before hydration is replayed, never sent natively.
  async function submit(formData: FormData) {
    setFormError(null);
    let target: { addressId: string } | { newAddress: AddressInput };
    if (selected === 'new') {
      const raw = Object.fromEntries([...formData].filter(([, v]) => v !== ''));
      const parsed = AddressInputSchema.safeParse(raw);
      if (!parsed.success) {
        setErrors(toErrors(parsed.error.issues));
        kept.keep(formData);
        return;
      }
      target = { newAddress: parsed.data };
    } else {
      target = { addressId: selected };
    }
    setErrors({});
    try {
      onPlaced(
        await postJson<OrderDto>('/api/v1/orders', {
          listingId: quote.listingId,
          ...(quote.variationId ? { variationId: quote.variationId } : {}),
          quantity: quote.quantity,
          ...target,
        }),
      );
    } catch (error) {
      setFormError(errorMessage(error instanceof ApiError ? error : null));
      kept.keep(formData);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.address.title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form key={kept.key} action={submit} noValidate className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}
          {addresses.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="sr-only">{t.address.legend}</legend>
              {addresses.map((address) => (
                <label
                  key={address.id}
                  className="flex cursor-pointer gap-3 rounded-lg border p-3 has-[:checked]:border-primary"
                >
                  <input
                    type="radio"
                    name="address"
                    checked={selected === address.id}
                    onChange={() => setSelected(address.id)}
                  />
                  <span className="text-sm">
                    <span className="font-medium">
                      {address.streetName} {address.streetNumber}
                      {address.apartment ? `, ${address.apartment}` : ''}
                    </span>
                    <br />
                    <span className="text-muted-foreground">
                      {address.city}, {address.state} · {address.contactName}
                    </span>
                  </span>
                </label>
              ))}
              <label className="flex cursor-pointer gap-3 rounded-lg border p-3 has-[:checked]:border-primary">
                <input
                  type="radio"
                  name="address"
                  checked={selected === 'new'}
                  onChange={() => setSelected('new')}
                />
                <span className="text-sm font-medium">{t.address.useNew}</span>
              </label>
            </fieldset>
          )}
          {selected === 'new' && <NewAddressFields errors={errors} value={kept.value} />}
          <SubmitButton size="lg" label={t.address.submit} pendingLabel={t.address.pending} />
        </form>
      </CardContent>
    </Card>
  );
}

function NewAddressFields({
  errors,
  value,
}: {
  errors: Errors;
  value: (name: string) => string | undefined;
}) {
  const f = t.address.fields;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field
        name="contactName"
        defaultValue={value('contactName')}
        label={f.contactName}
        autoComplete="name"
        errors={errors}
      />
      <Field
        name="contactPhone"
        defaultValue={value('contactPhone')}
        label={f.contactPhone}
        autoComplete="tel"
        errors={errors}
        type="tel"
        placeholder={t.address.placeholders.contactPhone}
      />
      <Field
        name="streetName"
        defaultValue={value('streetName')}
        label={f.streetName}
        autoComplete="address-line1"
        errors={errors}
        placeholder={t.address.placeholders.streetName}
      />
      <div className="grid grid-cols-2 gap-4">
        <Field
          name="streetNumber"
          defaultValue={value('streetNumber')}
          label={f.streetNumber}
          errors={errors}
          placeholder={t.address.placeholders.streetNumber}
        />
        <Field
          name="apartment"
          defaultValue={value('apartment')}
          label={f.apartment}
          autoComplete="address-line2"
          errors={errors}
        />
      </div>
      <Field
        name="references"
        defaultValue={value('references')}
        label={f.references}
        errors={errors}
      />
      <Field
        name="city"
        defaultValue={value('city')}
        label={f.city}
        autoComplete="address-level2"
        errors={errors}
      />
      <Field
        name="state"
        defaultValue={value('state')}
        label={f.state}
        autoComplete="address-level1"
        errors={errors}
      />
      <Field
        name="zipCode"
        defaultValue={value('zipCode')}
        label={f.zipCode}
        autoComplete="postal-code"
        errors={errors}
      />
    </div>
  );
}

function PaymentStep({ order }: { order: OrderDto }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const kept = useKeptValues();

  async function submit(formData: FormData) {
    setMessage(null);
    // After a failed attempt the card stays filled in, except the security code.
    const keepCard = () => kept.keep(formData, ['securityCode']);
    const parsed = PayOrderSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      keepCard();
      return;
    }
    setErrors({});
    try {
      // A new key per attempt: a double click or a network retry of *this* attempt is
      // deduplicated by the API, while a deliberate retry after a rejection is a new charge.
      const result = await postJson<PaymentResultDto>(
        `/api/v1/orders/${order.id}/payments`,
        parsed.data,
        { 'idempotency-key': crypto.randomUUID() },
      );
      if (result.status === 'approved') {
        router.push(`/account/purchases/${order.id}?paid=1`);
        router.refresh();
        return;
      }
      keepCard();
      setMessage(
        result.status === 'pending'
          ? { kind: 'info', text: t.payment.pendingMessage }
          : {
              kind: 'error',
              text: t.payment.rejections[result.statusDetail ?? ''] ?? t.payment.rejected,
            },
      );
    } catch (error) {
      keepCard();
      setMessage({
        kind: 'error',
        text: errorMessage(error instanceof ApiError ? error : null),
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-success" /> {t.payment.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert>
          {t.payment.testCard} <code>APRO</code> {t.payment.approves}, <code>OTHE</code>{' '}
          {t.payment.rejects}, <code>CONT</code> {t.payment.staysPending}.
        </Alert>
        {message && (
          <Alert
            variant={message.kind === 'error' ? 'error' : 'info'}
            data-testid="payment-message"
          >
            {message.text}
          </Alert>
        )}
        <form key={kept.key} action={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              name="cardNumber"
              defaultValue={kept.value('cardNumber')}
              label={t.payment.cardNumber}
              autoComplete="off"
              inputMode="numeric"
              errors={errors}
              placeholder="4509 9535 6623 3704"
            />
          </div>
          <div className="sm:col-span-2">
            <Field
              name="holderName"
              defaultValue={kept.value('holderName')}
              label={t.payment.holderName}
              autoComplete="off"
              errors={errors}
            />
          </div>
          <Field
            name="expiry"
            defaultValue={kept.value('expiry')}
            label={t.payment.expiry}
            autoComplete="off"
            errors={errors}
            placeholder="11/30"
          />
          <Field
            name="securityCode"
            label={t.payment.securityCode}
            autoComplete="off"
            inputMode="numeric"
            errors={errors}
            placeholder="123"
          />
          <div className="sm:col-span-2">
            <SubmitButton size="lg" label={t.payment.submit} pendingLabel={t.payment.pending} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function OrderSummary({ quote }: { quote: CheckoutQuoteDto }) {
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>{t.summary.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex gap-3">
          {quote.pictureUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- local SVG files
            <img src={quote.pictureUrl} alt="" className="size-16 rounded-md object-cover" />
          )}
          <div>
            <p className="font-medium">{quote.title}</p>
            {quote.variationLabel && (
              <p className="text-sm text-muted-foreground" data-testid="checkout-variation">
                {quote.variationLabel}
              </p>
            )}
            <p className="text-muted-foreground">
              {fill(t.summary.quantity, { count: quote.quantity })}
            </p>
          </div>
        </div>
        <dl className="space-y-2 border-t pt-4">
          <Row label={t.summary.products}>{formatMoney(quote.subtotal)}</Row>
          <Row label={t.summary.shipping}>
            {quote.shipping.amount === '0' ? (
              <span className="text-success">{t.summary.free}</span>
            ) : (
              formatMoney(quote.shipping)
            )}
          </Row>
          <Row label={<strong>{t.summary.total}</strong>}>
            <strong data-testid="checkout-total">{formatMoney(quote.total)}</strong>
          </Row>
        </dl>
      </CardContent>
    </Card>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Field({
  name,
  label,
  errors,
  ...input
}: {
  name: string;
  label: string;
  errors: Errors;
  type?: string;
  autoComplete?: string;
  inputMode?: 'numeric';
  placeholder?: string;
  defaultValue?: string | undefined;
}) {
  const error = errors[name];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        {...input}
      />
      {error && (
        <p id={`${name}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function toErrors(issues: { path: PropertyKey[]; message: string }[]): Errors {
  const errors: Errors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? 'form');
    errors[key] ??= FIELD_ERRORS[key] ?? issue.message;
  }
  return errors;
}
