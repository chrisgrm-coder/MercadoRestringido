import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { PaymentGateway } from './payment-gateway.js';
import { PAYMENT_UPDATED, type PaymentUpdatedPayload } from './payments-events.js';

/** Signatures older (or newer) than this are refused, so a captured webhook cannot be replayed. */
const SIGNATURE_TOLERANCE_MS = 5 * 60_000;

export interface WebhookRequest {
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string | undefined;
}

/**
 * Receives the PSP's payment notifications (Mercado Pago style).
 *
 * 1. The `x-signature` HMAC is checked first: anything unsigned or stale is refused.
 * 2. The body is only a hint: the payment is read back from the PSP, which is the truth.
 * 3. A pending payment that became approved or rejected is recorded and `PAYMENT_UPDATED`
 *    is appended in the same transaction. Repeated notifications change nothing.
 *
 * A payment we do not know yet (its charge request has not come back) answers 404, so the
 * PSP retries later.
 */
@Injectable()
export class PaymentWebhookService {
  private readonly logger = new Logger(PaymentWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly outbox: OutboxService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async receive(request: WebhookRequest): Promise<void> {
    const { dataId } = request;
    if (!dataId || !this.validSignature(request)) {
      throw new DomainProblem(
        HttpStatus.UNAUTHORIZED,
        'invalid_webhook_signature',
        'The webhook signature is missing, invalid or too old.',
      );
    }

    const payment = await this.prisma.client.payment.findFirst({
      where: { pspPaymentId: dataId },
    });
    if (!payment) {
      throw new DomainProblem(
        HttpStatus.NOT_FOUND,
        'payment_not_found',
        'Unknown payment. If it was just created, the notification will be retried.',
      );
    }
    if (payment.status !== 'pending') return; // already settled: nothing to do

    const current = await this.gateway.getPayment(dataId);
    if (!current || current.status === 'pending') return;
    if (current.externalReference !== payment.purchaseId) {
      this.logger.warn(`PSP payment ${dataId} does not belong to purchase ${payment.purchaseId}`);
      return;
    }
    const { status, statusDetail } = current;

    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: 'pending' },
        data: { status, statusDetail },
      });
      if (count === 0) return; // a concurrent notification got there first
      await this.outbox.append<PaymentUpdatedPayload>(tx, {
        type: PAYMENT_UPDATED,
        aggregate: `payment:${payment.id}`,
        payload: {
          paymentId: payment.id,
          purchaseId: payment.purchaseId,
          payerId: payment.payerId,
          status,
          statusDetail,
        },
      });
    });
  }

  private validSignature({ signature, requestId, dataId }: WebhookRequest): boolean {
    if (!signature || !requestId || !dataId) return false;
    const parts = new Map(
      signature.split(',').map((part) => {
        const [key, ...value] = part.trim().split('=');
        return [key, value.join('=')] as const;
      }),
    );
    const ts = parts.get('ts');
    const v1 = parts.get('v1');
    if (!ts || !v1 || !/^\d+$/.test(ts) || !/^[0-9a-f]{64}$/.test(v1)) return false;
    // Real time on purpose: the PSP signs with its own clock, not the simulated one.
    if (Math.abs(Date.now() - Number(ts)) > SIGNATURE_TOLERANCE_MS) return false;
    const expected = createHmac('sha256', this.env.FAKE_PSP_WEBHOOK_SECRET)
      .update(`id:${dataId};request-id:${requestId};ts:${ts};`)
      .digest();
    return timingSafeEqual(expected, Buffer.from(v1, 'hex'));
  }
}
