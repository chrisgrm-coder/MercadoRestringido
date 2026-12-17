import { HttpStatus, Injectable } from '@nestjs/common';
import { Money } from '@mr/money';
import { Clock } from '../../../shared/clock/clock.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { type CardDetails, PaymentGateway } from './payment-gateway.js';

export interface ChargePurchaseCommand {
  purchaseId: string;
  payerId: string;
  amount: Money;
  description: string;
  card: CardDetails;
  /** Interest-free installments chosen by the buyer (1: a single payment). */
  installments: number;
  idempotencyKey: string;
}

export interface RefundOrderCommand {
  purchaseId: string;
  orderId: string;
  /** The order's whole total. */
  amount: Money;
}

export interface PaymentOutcome {
  paymentId: string;
  status: 'approved' | 'pending' | 'rejected';
  statusDetail: string | null;
  /** True when this call replayed an earlier attempt with the same idempotency key. */
  replayed: boolean;
}

/**
 * Charges a purchase through the PSP and records every attempt.
 *
 * Idempotency: the payment row is keyed by the client's Idempotency-Key and the same key is
 * forwarded to the PSP. A retry after a crash or timeout re-asks the PSP with that key and
 * gets the original outcome, so a buyer is never charged twice.
 *
 * An attempt whose answer never came stays `processing`: the PSP may have charged it. The next
 * attempt of that purchase, even with a new key (the web sends one per click), resumes it with
 * its original key instead of starting a second charge. The purchase's `charging_since`
 * guarantees that only one attempt runs at a time.
 */
@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly clock: Clock,
  ) {}

  /**
   * Gives one order's whole amount back to the buyer, on the payment that paid its purchase.
   * Once per order, ever: the refund row is unique per order and the PSP's idempotency key is
   * derived from it, so retries and concurrent calls refund a single time.
   */
  async refundOrder(command: RefundOrderCommand): Promise<void> {
    const payment = await this.prisma.client.payment.findFirst({
      where: { purchaseId: command.purchaseId, status: { in: ['approved', 'refunded'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!payment?.pspPaymentId) {
      throw new Error(`Purchase ${command.purchaseId} has no approved payment to refund`);
    }
    let refund = await this.prisma.client.refund.findUnique({
      where: { orderId: command.orderId },
    });
    if (refund?.status === 'approved') return;
    if (!refund) {
      // INSERT … ON CONFLICT DO NOTHING: two clicks at once share one row.
      await this.prisma.client.refund.createMany({
        data: {
          paymentId: payment.id,
          orderId: command.orderId,
          amountMinor: command.amount.amount,
          currency: command.amount.currency,
          status: 'processing',
          createdAt: this.clock.now(),
        },
        skipDuplicates: true,
      });
      refund = await this.prisma.client.refund.findUniqueOrThrow({
        where: { orderId: command.orderId },
      });
    }

    const { pspRefundId } = await this.gateway.refund({
      pspPaymentId: payment.pspPaymentId,
      amount: Money.of(refund.amountMinor, command.amount.currency),
      idempotencyKey: `refund-${command.orderId}`,
    });

    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.refund.updateMany({
        where: { id: refund.id, status: 'processing' },
        data: { status: 'approved', pspRefundId },
      });
      if (count === 0) return; // a concurrent call recorded it
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data: { refundedMinor: { increment: refund.amountMinor } },
      });
      if (updated.refundedMinor >= updated.amountMinor) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'refunded' } });
      }
    });
  }

  /** The finished outcome of an earlier request with this key for this purchase, if any. */
  async previousOutcome(
    purchaseId: string,
    payerId: string,
    idempotencyKey: string,
  ): Promise<PaymentOutcome | null> {
    const row = await this.prisma.client.payment.findFirst({
      where: { idempotencyKey, purchaseId, payerId, status: { not: 'processing' } },
    });
    return row
      ? {
          paymentId: row.id,
          status: outcomeStatus(row.status),
          statusDetail: row.statusDetail,
          replayed: true,
        }
      : null;
  }

  /**
   * The payment's status now. A pending charge may have been settled by a webhook while its
   * request was still on the way back, so the caller trusts this over the charge's answer.
   */
  async currentStatus(paymentId: string): Promise<PaymentOutcome['status'] | 'processing'> {
    const row = await this.prisma.client.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { status: true },
    });
    return row.status === 'processing' ? 'processing' : outcomeStatus(row.status);
  }

  async chargePurchase(command: ChargePurchaseCommand): Promise<PaymentOutcome> {
    const existing = await this.prisma.client.payment.findUnique({
      where: { idempotencyKey: command.idempotencyKey },
    });
    if (
      existing &&
      (existing.purchaseId !== command.purchaseId || existing.payerId !== command.payerId)
    ) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'idempotency_key_reused',
        'This Idempotency-Key was already used for a different payment.',
      );
    }
    if (existing && existing.status !== 'processing') {
      return {
        paymentId: existing.id,
        status: outcomeStatus(existing.status),
        statusDetail: existing.statusDetail,
        replayed: true,
      };
    }

    const now = this.clock.now();
    const payment =
      existing ??
      (await this.prisma.client.payment.findFirst({
        where: {
          purchaseId: command.purchaseId,
          payerId: command.payerId,
          status: 'processing',
        },
        orderBy: { createdAt: 'asc' },
      })) ??
      (await this.prisma.client.payment.create({
        data: {
          purchaseId: command.purchaseId,
          payerId: command.payerId,
          amountMinor: command.amount.amount,
          currency: command.amount.currency,
          status: 'processing',
          installments: command.installments,
          idempotencyKey: command.idempotencyKey,
          createdAt: now,
        },
      }));

    const result = await this.gateway.charge({
      amount: command.amount,
      externalReference: command.purchaseId,
      description: command.description,
      card: command.card,
      installments: command.installments,
      idempotencyKey: payment.idempotencyKey,
    });

    // Only from `processing`: a webhook may already have settled a pending payment.
    await this.prisma.client.payment.updateMany({
      where: { id: payment.id, status: 'processing' },
      data: {
        status: result.status,
        statusDetail: result.statusDetail,
        pspPaymentId: result.pspPaymentId,
        cardLastFour: result.cardLastFour,
        installments: result.installments,
      },
    });
    return {
      paymentId: payment.id,
      status: result.status,
      statusDetail: result.statusDetail,
      replayed: false,
    };
  }
}

/** A refund later does not change how the charge itself ended: it was approved. */
function outcomeStatus(status: string): PaymentOutcome['status'] {
  return status === 'refunded' ? 'approved' : (status as PaymentOutcome['status']);
}
