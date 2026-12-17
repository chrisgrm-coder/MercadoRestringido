'use client';

import {
  type AddressDto,
  type AddressInput,
  AddressInputSchema,
  type PaymentResultDto,
  PayPurchaseSchema,
  type PurchaseDto,
} from '@mr/contracts';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { AddressFields } from '@/components/account/address-fields';
import { VerifyEmailCard } from '@/components/auth/verify-email-card';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, type FieldErrors, toFieldErrors } from '@/components/ui/form-field';
import { SubmitButton } from '@/components/ui/submit-button';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, getJson, postJson } from '@/lib/client-api';
import {
  type CheckoutSummary,
  paidHref,
  type Placement,
  summaryFromPurchase,
} from '@/lib/checkout';
import { formatMoney, formatTime, formatWeekday } from '@/lib/format';
import { shippingLabel } from '@/lib/shipment';
import { useKeptValues } from '@/lib/use-kept-values';

type Step = 'address' | 'payment';
type Errors = FieldErrors;

const t = getDictionary().checkout;

/** How often the page asks whether a pending payment was settled (by the PSP's webhook). */
const PENDING_POLL_MS = 2_000;

/** Field-level messages come from the dictionary, not from the (English) Zod schemas. */
const FIELD_ERRORS: Record<string, string> = {
  ...getDictionary().addressForm.errors,
  ...t.payment.errors,
};
const toErrors = (issues: Parameters<typeof toFieldErrors>[0]) =>
  toFieldErrors(issues, FIELD_ERRORS, getDictionary().errors.generic);

interface Props {
  summary: CheckoutSummary;
  placement: Placement;
  email: string;
  emailVerified: boolean;
  addresses: AddressDto[];
  checkoutUrl: string;
}

/**
 * Checkout for "Buy now" and for the cart: confirm the e-mail if needed, choose the address
 * (which places the purchase and reserves the stock), then pay with a test card.
 */
export function CheckoutFlow({
  summary,
  placement,
  email,
  emailVerified,
  addresses,
  checkoutUrl,
}: Props) {
  const [step, setStep] = useState<Step>('address');
  const [purchase, setPurchase] = useState<PurchaseDto | null>(null);
  // Once placed, show what will be charged.
  const shown = purchase ? summaryFromPurchase(purchase, placement.from === 'cart') : summary;
  const startOver = placement.from === 'cart' ? '/cart' : `/listing/${placement.listing.listingId}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        {!emailVerified ? (
          <VerifyEmailCard title={t.verifyTitle} email={email} callbackUrl={checkoutUrl} />
        ) : step === 'address' || !purchase ? (
          <AddressStep
            placement={placement}
            addresses={addresses}
            onPlaced={(placed) => {
              setPurchase(placed);
              setStep('payment');
            }}
          />
        ) : (
          <PaymentStep purchase={purchase} startOver={startOver} />
        )}
      </div>
      <OrderSummary summary={shown} />
    </div>
  );
}

function AddressStep({
  placement,
  addresses,
  onPlaced,
}: {
  placement: Placement;
  addresses: AddressDto[];
  onPlaced: (purchase: PurchaseDto) => void;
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
      onPlaced(await postJson<PurchaseDto>('/api/v1/purchases', { ...placement, ...target }));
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
          {selected === 'new' && <AddressFields errors={errors} value={kept.value} />}
          <SubmitButton size="lg" label={t.address.submit} pendingLabel={t.address.pending} />
        </form>
      </CardContent>
    </Card>
  );
}

function PaymentStep({ purchase, startOver }: { purchase: PurchaseDto; startOver: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [expired, setExpired] = useState(false);
  // The PSP left the payment pending (CONT): wait for its webhook instead of showing the form.
  const [waiting, setWaiting] = useState(false);
  const kept = useKeptValues();
  const options = purchase.installmentOptions;

  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    const poll = async () => {
      try {
        const current = await getJson<PurchaseDto>(`/api/v1/purchases/${purchase.id}`);
        if (stopped) return;
        if (current.status === 'paid') {
          stopped = true;
          router.push(paidHref(purchase));
          router.refresh();
        } else if (current.status === 'payment_rejected') {
          stopped = true;
          setWaiting(false);
          setMessage({ kind: 'error', text: t.payment.rejectedLater });
        } else if (current.status === 'expired') {
          stopped = true;
          setWaiting(false);
          setExpired(true);
          setMessage({ kind: 'error', text: errorMessage({ code: 'checkout_expired' }) });
        }
      } catch {
        // A network hiccup: try again on the next tick.
      }
    };
    const timer = setInterval(() => void poll(), PENDING_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [waiting, purchase, router]);

  async function submit(formData: FormData) {
    setMessage(null);
    // After a failed attempt the card stays filled in, except the security code.
    const keepCard = () => kept.keep(formData, ['securityCode']);
    const parsed = PayPurchaseSchema.safeParse({
      ...Object.fromEntries(formData),
      installments: Number(formData.get('installments') ?? 1),
    });
    if (!parsed.success) {
      setErrors(toErrors(parsed.error.issues));
      keepCard();
      return;
    }
    setErrors({});
    try {
      // A new key per attempt: a double click or a network retry of *this* attempt is
      // deduplicated by the API, while a deliberate retry after a rejection is a new charge.
      // If the provider never answered, the API resumes that attempt whatever the key.
      const result = await postJson<PaymentResultDto>(
        `/api/v1/purchases/${purchase.id}/payments`,
        parsed.data,
        { 'idempotency-key': crypto.randomUUID() },
      );
      if (result.status === 'approved') {
        router.push(paidHref(purchase));
        router.refresh();
        return;
      }
      keepCard();
      if (result.status === 'pending') {
        setWaiting(true);
        return;
      }
      setMessage({
        kind: 'error',
        text: t.payment.rejections[result.statusDetail ?? ''] ?? t.payment.rejected,
      });
    } catch (error) {
      keepCard();
      if (error instanceof ApiError && error.code === 'checkout_expired') setExpired(true);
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
        <p className="text-sm text-muted-foreground" data-testid="reserved-until">
          {fill(t.payment.reservedUntil, { time: formatTime(purchase.expiresAt) })}
        </p>
        <Alert>
          {t.payment.testCard} <code>APRO</code> {t.payment.approves}, <code>OTHE</code>{' '}
          {t.payment.rejects}, <code>CONT</code> {t.payment.staysPending}.
        </Alert>
        {waiting && (
          <div
            className="flex gap-3 rounded-lg border bg-muted/40 p-4 text-sm"
            role="status"
            data-testid="payment-waiting"
          >
            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
            <div className="space-y-1">
              <p className="font-medium">{t.payment.waitingTitle}</p>
              <p className="text-muted-foreground">{t.payment.waiting}</p>
              <p className="text-muted-foreground">
                {t.payment.waitingFallback}{' '}
                <Link href="/account/purchases" className="text-primary hover:underline">
                  {getDictionary().account.purchases}
                </Link>
                .
              </p>
            </div>
          </div>
        )}
        {message && (
          <Alert
            variant={message.kind === 'error' ? 'error' : 'info'}
            data-testid="payment-message"
          >
            {message.text}
            {expired && (
              <>
                {' '}
                <Link href={startOver} className="font-medium text-primary hover:underline">
                  {t.payment.startOver}
                </Link>
              </>
            )}
          </Alert>
        )}
        <form
          key={kept.key}
          action={submit}
          noValidate
          hidden={waiting}
          className="grid gap-4 sm:grid-cols-2"
        >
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
          {options.length > 1 && (
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="installments" className="text-sm font-medium">
                {t.payment.installments}
              </label>
              <select
                id="installments"
                name="installments"
                defaultValue={kept.value('installments') ?? '1'}
                className="h-10 w-full rounded-md border bg-card px-3 text-sm"
              >
                {options.map((option) => (
                  <option key={option.count} value={option.count}>
                    {option.count === 1
                      ? fill(t.payment.installmentsOne, { amount: formatMoney(option.amount) })
                      : fill(t.payment.installmentsMany, {
                          count: option.count,
                          amount: formatMoney(option.amount),
                        })}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="sm:col-span-2">
            <SubmitButton size="lg" label={t.payment.submit} pendingLabel={t.payment.pending} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function OrderSummary({ summary }: { summary: CheckoutSummary }) {
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>{t.summary.title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {summary.packs.map((pack) => (
          <div key={pack.key} className="space-y-3" data-testid="checkout-pack">
            {pack.seller && (
              <p className="text-xs font-medium text-muted-foreground">
                {fill(t.summary.soldBy, { seller: pack.seller })}
              </p>
            )}
            {pack.items.map((item) => (
              <div key={item.key} className="flex gap-3" data-testid="checkout-item">
                {item.pictureUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- local files
                  <img src={item.pictureUrl} alt="" className="size-16 rounded-md object-cover" />
                )}
                <div>
                  <p className="font-medium">{item.title}</p>
                  {item.variationLabel && (
                    <p className="text-sm text-muted-foreground" data-testid="checkout-variation">
                      {item.variationLabel}
                    </p>
                  )}
                  <p className="text-muted-foreground">
                    {fill(t.summary.quantity, { count: item.quantity })}
                  </p>
                </div>
              </div>
            ))}
            {pack.estimatedDelivery && (
              <p className="text-success" data-testid="checkout-arrival">
                {fill(t.summary.arrives, { day: formatWeekday(pack.estimatedDelivery) })}
              </p>
            )}
          </div>
        ))}
        <dl className="space-y-2 border-t pt-4">
          <Row label={t.summary.products}>{formatMoney(summary.subtotal)}</Row>
          <Row
            label={<span data-testid="shipping-label">{shippingLabel(summary.shippingTo)}</span>}
          >
            {summary.shipping.amount === '0' ? (
              <span className="text-success">{t.summary.free}</span>
            ) : (
              formatMoney(summary.shipping)
            )}
          </Row>
          <Row label={<strong>{t.summary.total}</strong>}>
            <strong data-testid="checkout-total">{formatMoney(summary.total)}</strong>
          </Row>
        </dl>
        {summary.shippingTo.estimated && (
          <p className="text-xs text-muted-foreground">{t.summary.estimatedNote}</p>
        )}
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
