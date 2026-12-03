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
import { type FormEvent, type ReactNode, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth-client';
import { ApiError, postJson } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';

type Step = 'address' | 'payment';
type Errors = Record<string, string>;

const REJECTION_MESSAGES: Record<string, string> = {
  cc_rejected_other_reason: 'The card was rejected. Try again or use another card.',
  cc_rejected_insufficient_amount: 'The card has insufficient funds.',
  cc_rejected_bad_filled_security_code: 'The security code is wrong.',
  cc_rejected_bad_filled_date: 'The expiry date is wrong.',
};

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
        <h1 className="text-2xl font-semibold">Checkout</h1>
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
          <MailCheck className="size-5 text-primary" /> Confirm your email to buy
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>
          We sent a link to <strong>{email}</strong>. Open it and you will come straight back to
          this purchase.
        </p>
        <p className="text-muted-foreground">
          Emails are simulated: they arrive in the local inbox at{' '}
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
        {status === 'sent' && <Alert variant="success">We sent you a new link.</Alert>}
        {status === 'error' && (
          <Alert variant="error">We could not send the email. Try again.</Alert>
        )}
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={resend} disabled={status === 'sending'}>
            Send the link again
          </Button>
          <Button onClick={() => router.refresh()}>I have confirmed it</Button>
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
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    let target: { addressId: string } | { newAddress: AddressInput };
    if (selected === 'new') {
      const raw = Object.fromEntries(
        [...new FormData(event.currentTarget)].filter(([, v]) => v !== ''),
      );
      const parsed = AddressInputSchema.safeParse(raw);
      if (!parsed.success) {
        setErrors(toErrors(parsed.error.issues));
        return;
      }
      target = { newAddress: parsed.data };
    } else {
      target = { addressId: selected };
    }
    setErrors({});
    setPending(true);
    try {
      onPlaced(
        await postJson<OrderDto>('/api/v1/orders', {
          listingId: quote.listingId,
          quantity: quote.quantity,
          ...target,
        }),
      );
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Something went wrong.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Where should we send it?</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}
          {addresses.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="sr-only">Shipping address</legend>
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
                      {address.zipCode} {address.city}, {address.state} · {address.contactName}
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
                <span className="text-sm font-medium">Use a new address</span>
              </label>
            </fieldset>
          )}
          {selected === 'new' && <NewAddressFields errors={errors} />}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? 'Reserving your item…' : 'Continue to payment'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function NewAddressFields({ errors }: { errors: Errors }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field name="contactName" label="Recipient" autoComplete="name" errors={errors} />
      <Field name="contactPhone" label="Phone" autoComplete="tel" errors={errors} type="tel" />
      <Field name="streetName" label="Street" autoComplete="address-line1" errors={errors} />
      <div className="grid grid-cols-2 gap-4">
        <Field name="streetNumber" label="Number" errors={errors} />
        <Field
          name="apartment"
          label="Apt (optional)"
          autoComplete="address-line2"
          errors={errors}
        />
      </div>
      <Field name="zipCode" label="Postal code" autoComplete="postal-code" errors={errors} />
      <Field name="city" label="City" autoComplete="address-level2" errors={errors} />
      <Field name="state" label="State / province" autoComplete="address-level1" errors={errors} />
      <Field name="references" label="References (optional)" errors={errors} />
    </div>
  );
}

function PaymentStep({ order }: { order: OrderDto }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const parsed = PayOrderSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setPending(true);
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
      setMessage(
        result.status === 'pending'
          ? { kind: 'info', text: 'Your payment is being processed. Check My purchases later.' }
          : {
              kind: 'error',
              text:
                REJECTION_MESSAGES[result.statusDetail ?? ''] ??
                'The payment was rejected. Try another card.',
            },
      );
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof ApiError ? error.message : 'Something went wrong.',
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-success" /> Item reserved. How do you want to pay?
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert>
          Test card: any 16-digit number, any future expiry and any 3-digit code. The{' '}
          <strong>cardholder name</strong> picks the result: <code>APRO</code> approves,{' '}
          <code>OTHE</code> rejects, <code>CONT</code> stays pending.
        </Alert>
        {message && (
          <Alert
            variant={message.kind === 'error' ? 'error' : 'info'}
            data-testid="payment-message"
          >
            {message.text}
          </Alert>
        )}
        <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              name="cardNumber"
              label="Card number"
              autoComplete="off"
              inputMode="numeric"
              errors={errors}
              placeholder="4509 9535 6623 3704"
            />
          </div>
          <div className="sm:col-span-2">
            <Field name="holderName" label="Cardholder name" autoComplete="off" errors={errors} />
          </div>
          <Field
            name="expiry"
            label="Expiry (MM/YY)"
            autoComplete="off"
            errors={errors}
            placeholder="11/30"
          />
          <Field
            name="securityCode"
            label="Security code"
            autoComplete="off"
            inputMode="numeric"
            errors={errors}
            placeholder="123"
          />
          <div className="sm:col-span-2">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? 'Paying…' : 'Pay'}
            </Button>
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
        <CardTitle>Summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex gap-3">
          {quote.pictureUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- local SVG files
            <img src={quote.pictureUrl} alt="" className="size-16 rounded-md object-cover" />
          )}
          <div>
            <p className="font-medium">{quote.title}</p>
            <p className="text-muted-foreground">Quantity: {quote.quantity}</p>
          </div>
        </div>
        <dl className="space-y-2 border-t pt-4">
          <Row label="Products">{formatMoney(quote.subtotal)}</Row>
          <Row label="Shipping">
            {quote.shipping.amount === '0' ? (
              <span className="text-success">Free</span>
            ) : (
              formatMoney(quote.shipping)
            )}
          </Row>
          <Row label={<strong>Total</strong>}>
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
    errors[key] ??= issue.message;
  }
  return errors;
}
