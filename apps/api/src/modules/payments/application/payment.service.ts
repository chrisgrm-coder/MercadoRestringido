import { HttpStatus, Injectable } from '@nestjs/common';
import type { Money } from '@mr/money';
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
 */
@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: PaymentGateway,
    private readonly clock: Clock,
  ) {}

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
          status: row.status as PaymentOutcome['status'],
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
    return row.status as PaymentOutcome['status'] | 'processing';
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
        status: existing.status as PaymentOutcome['status'],
        statusDetail: existing.statusDetail,
        replayed: true,
      };
    }

    const now = this.clock.now();
    const payment =
      existing ??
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
      idempotencyKey: command.idempotencyKey,
    });

    // Only from `processing`: a webhook may already have settled a pending payment.
    await this.prisma.client.payment.updateMany({
      where: { id: payment.id, status: 'processing' },
      data: {
        status: result.status,
        statusDetail: result.statusDetail,
        pspPaymentId: result.pspPaymentId,
        cardLastFour: result.cardLastFour,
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
