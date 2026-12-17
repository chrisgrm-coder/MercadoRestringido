import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import {
  type ChargeRequest,
  type ChargeResult,
  PaymentGateway,
  type PayoutRequest,
  type PayoutResult,
  type PspPayment,
  type RefundRequest,
} from '../application/payment-gateway.js';

const TIMEOUT_MS = 10_000;

/** Charges cards through the fake PSP's `POST /v1/payments` and reads `GET /v1/payments/:id`. */
@Injectable()
export class FakePspGateway extends PaymentGateway {
  private readonly logger = new Logger(FakePspGateway.name);

  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    let response: Response;
    try {
      response = await fetch(new URL('/v1/payments', this.env.FAKE_PSP_URL), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': request.idempotencyKey,
        },
        body: JSON.stringify({
          amount: request.amount.amount.toString(),
          currency: request.amount.currency,
          externalReference: request.externalReference,
          description: request.description,
          installments: request.installments,
          card: request.card,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Fake PSP unreachable: ${String(error)}`);
      throw pspUnavailable();
    }
    if (!response.ok) {
      this.logger.warn(`Fake PSP answered ${response.status}: ${await response.text()}`);
      throw pspUnavailable();
    }
    const body = (await response.json()) as {
      id: string;
      status: ChargeResult['status'];
      statusDetail: string;
      cardLastFour: string;
      installments: number;
    };
    return {
      pspPaymentId: body.id,
      status: body.status,
      statusDetail: body.statusDetail,
      cardLastFour: body.cardLastFour,
      installments: body.installments,
    };
  }

  async refund(request: RefundRequest): Promise<{ pspRefundId: string }> {
    let response: Response;
    try {
      response = await fetch(
        new URL(
          `/v1/payments/${encodeURIComponent(request.pspPaymentId)}/refunds`,
          this.env.FAKE_PSP_URL,
        ),
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'idempotency-key': request.idempotencyKey,
          },
          body: JSON.stringify({ amount: request.amount.amount.toString() }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch (error) {
      this.logger.warn(`Fake PSP unreachable: ${String(error)}`);
      throw pspUnavailable();
    }
    if (!response.ok) {
      this.logger.warn(`Fake PSP refused a refund (${response.status}): ${await response.text()}`);
      throw pspUnavailable();
    }
    const body = (await response.json()) as { id: string };
    return { pspRefundId: body.id };
  }

  async payout(request: PayoutRequest): Promise<PayoutResult> {
    let response: Response;
    try {
      response = await fetch(new URL('/v1/payouts', this.env.FAKE_PSP_URL), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': request.idempotencyKey,
        },
        body: JSON.stringify({
          amount: request.amount.amount.toString(),
          currency: request.amount.currency,
          externalReference: request.externalReference,
          account: request.account,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Fake PSP unreachable: ${String(error)}`);
      throw pspUnavailable();
    }
    if (!response.ok) {
      this.logger.warn(`Fake PSP refused a payout (${response.status})`);
      throw pspUnavailable();
    }
    const body = (await response.json()) as {
      id: string;
      status: PayoutResult['status'];
      statusDetail: string;
    };
    return { pspPayoutId: body.id, status: body.status, statusDetail: body.statusDetail };
  }

  async findPayments(externalReference: string): Promise<ChargeResult[]> {
    const url = new URL('/v1/payments/search', this.env.FAKE_PSP_URL);
    url.searchParams.set('externalReference', externalReference);
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      this.logger.warn(`Fake PSP unreachable: ${String(error)}`);
      throw pspUnavailable();
    }
    if (!response.ok) throw pspUnavailable();
    const { results } = (await response.json()) as {
      results: (Omit<ChargeResult, 'pspPaymentId'> & { id: string })[];
    };
    return results.map((payment) => ({
      pspPaymentId: payment.id,
      status: payment.status,
      statusDetail: payment.statusDetail,
      cardLastFour: payment.cardLastFour,
      installments: payment.installments,
    }));
  }

  async getPayment(pspPaymentId: string): Promise<PspPayment | null> {
    let response: Response;
    try {
      response = await fetch(
        new URL(`/v1/payments/${encodeURIComponent(pspPaymentId)}`, this.env.FAKE_PSP_URL),
        { signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
    } catch (error) {
      this.logger.warn(`Fake PSP unreachable: ${String(error)}`);
      throw pspUnavailable();
    }
    if (response.status === 404) return null;
    if (!response.ok) throw pspUnavailable();
    const body = (await response.json()) as {
      id: string;
      status: PspPayment['status'];
      statusDetail: string;
      externalReference: string;
    };
    return {
      pspPaymentId: body.id,
      status: body.status,
      statusDetail: body.statusDetail,
      externalReference: body.externalReference,
    };
  }
}

function pspUnavailable(): DomainProblem {
  return new DomainProblem(
    HttpStatus.BAD_GATEWAY,
    'psp_unavailable',
    'The payment provider did not answer. Try again: you will not be charged twice.',
  );
}
