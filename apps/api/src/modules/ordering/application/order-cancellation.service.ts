import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import {
  BUYER_CANCEL_REASONS,
  type CancellationReason,
  type CancelledBy,
  type CancelReason,
  type OrderDto,
  SELLER_CANCEL_REASONS,
} from '@mr/contracts';
import type { Order } from '@mr/db';
import { isCurrencyCode, Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import { CLOCK_ADVANCED } from '../../../shared/clock/sim-clock.service.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PgBossService } from '../../../shared/jobs/pg-boss.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { CatalogReader } from '../../catalog/index.js';
import { PaymentService } from '../../payments/index.js';
import { ShipmentService } from '../../shipping/index.js';
import { OrderQueryService, orderNotFound } from './order-query.service.js';
import {
  ORDER_CANCELLED,
  ORDER_REFUNDED,
  type OrderCancelledPayload,
  type OrderRefundedPayload,
} from './ordering-events.js';
import { orderAmounts } from './purchase-settlement.service.js';

const REFUND_QUEUE = 'ordering.finish-cancellations';
const BATCH = 50;

/**
 * The buyer or the seller calls off a paid order that has not shipped, or nobody dispatched it
 * and the marketplace does; the buyer gets the whole order back (items and shipping).
 *
 * 1. One transaction cancels it: the item leaves its package (refused if it already shipped, and
 *    the lock on the package means it cannot ship afterwards), its units go back on sale and the
 *    order becomes `pending_cancel`. From here on there is no way back.
 * 2. The PSP refunds, outside any transaction, once per order whatever is retried.
 * 3. The order becomes `refunded` and `ordering.order_refunded` reverses the seller's ledger.
 *
 * If the PSP does not answer, the order stays in `pending_cancel` and a sweep every minute
 * finishes the refund. The same sweep, also run when the simulated clock moves, cancels the
 * sales that are still not dispatched long after their deadline.
 */
@Injectable()
export class OrderCancellationService implements OnModuleInit, OnApplicationBootstrap {
  static readonly CLOCK_HANDLER = 'ordering.cancel_not_dispatched_on_clock';
  private readonly logger = new Logger(OrderCancellationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly catalog: CatalogReader,
    private readonly payments: PaymentService,
    private readonly orders: OrderQueryService,
    private readonly shipments: ShipmentService,
    private readonly bus: EventBus,
    private readonly pgBoss: PgBossService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(CLOCK_ADVANCED, OrderCancellationService.CLOCK_HANDLER, async () => {
      await this.cancelNotDispatched();
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.RUN_WORKERS) return;
    const { boss } = this.pgBoss;
    await boss.createQueue(REFUND_QUEUE);
    await boss.schedule(REFUND_QUEUE, '* * * * *');
    await boss.work(REFUND_QUEUE, async () => {
      await this.cancelNotDispatched();
      await this.finishPending();
    });
  }

  async cancel(userId: string, orderId: string, reason: CancelReason): Promise<OrderDto> {
    await this.prisma.client.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM ordering.orders
         WHERE id = ${orderId}::uuid AND (buyer_id = ${userId} OR seller_id = ${userId})
           FOR UPDATE`;
      if (!locked) throw orderNotFound();
      const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      // Already cancelled, by a double click or by the other side: nothing else to do.
      if (order.status === 'pending_cancel' || order.status === 'refunded') return;
      if (order.status !== 'paid') {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'order_not_cancellable',
          'Only paid orders can be cancelled.',
        );
      }
      const by = order.sellerId === userId ? 'seller' : 'buyer';
      const allowed: readonly CancelReason[] =
        by === 'seller' ? SELLER_CANCEL_REASONS : BUYER_CANCEL_REASONS;
      if (!allowed.includes(reason)) {
        throw new DomainProblem(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'invalid_cancel_reason',
          `A ${by} cannot cancel with this reason.`,
        );
      }

      await this.callOff(tx, order, by, reason);
    });
    await this.tryFinish(orderId);
    return this.orders.get(userId, orderId);
  }

  /**
   * Cancels the sales nobody dispatched, so the buyer's money is never stuck: the seller had
   * their deadline and some business days more. Returns how many were cancelled.
   */
  async cancelNotDispatched(): Promise<number> {
    let total = 0;
    for (;;) {
      const orderIds = await this.shipments.givenUpOrders(BATCH);
      let cancelled = 0;
      for (const orderId of orderIds) {
        try {
          if (!(await this.giveUp(orderId))) continue;
          cancelled++;
          await this.tryFinish(orderId);
        } catch (error) {
          // Dispatched at the last moment: the sale goes on.
          this.logger.warn(`Order ${orderId} was not given up: ${String(error)}`);
        }
      }
      total += cancelled;
      if (cancelled === 0) break;
    }
    if (total > 0) this.logger.log(`Cancelled ${total} order(s) that were never dispatched`);
    return total;
  }

  private giveUp(orderId: string): Promise<boolean> {
    return this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (order?.status !== 'paid') return false;
      await this.callOff(tx, order, 'system', 'not_dispatched');
      return true;
    });
  }

  /** The point of no return, on a locked paid order. Fails if its package already shipped. */
  private async callOff(
    tx: Tx,
    order: Order,
    by: CancelledBy,
    reason: CancellationReason,
  ): Promise<void> {
    const now = this.clock.now();
    await this.shipments.removeOrder(tx, order.packId, order.id);
    const note = `Cancelled by the ${by} (${reason})`;
    const cancelled = await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'pending_cancel',
        cancelledBy: by,
        cancelReason: reason,
        cancelledAt: now,
        history: { create: { status: 'pending_cancel', note, at: now } },
      },
    });
    await this.catalog.releaseStock(tx, order.listingId, order.quantity, order.variationId);
    await this.catalog.unrecordSale(tx, order.listingId, order.quantity, order.variationId);
    await this.outbox.append<OrderCancelledPayload>(tx, {
      type: ORDER_CANCELLED,
      aggregate: `order:${order.id}`,
      payload: cancellationPayload(cancelled),
    });
  }

  private async tryFinish(orderId: string): Promise<void> {
    try {
      await this.finish(orderId);
    } catch (error) {
      // The cancellation stands; the sweep gives the money back as soon as the PSP answers.
      this.logger.warn(`Refund of order ${orderId} postponed: ${String(error)}`);
    }
  }

  /** Gives back the money of cancelled orders that are still waiting for it. */
  async finishPending(): Promise<number> {
    const pending = await this.prisma.client.order.findMany({
      where: { status: 'pending_cancel' },
      select: { id: true },
      orderBy: { cancelledAt: 'asc' },
      take: BATCH,
    });
    let finished = 0;
    for (const { id } of pending) {
      try {
        await this.finish(id);
        finished++;
      } catch (error) {
        this.logger.warn(`Refund of order ${id} still pending: ${String(error)}`);
      }
    }
    return finished;
  }

  private async finish(orderId: string): Promise<void> {
    const order = await this.prisma.client.order.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status !== 'pending_cancel') return;
    if (!isCurrencyCode(order.currency)) throw new Error(`Unsupported currency ${order.currency}`);

    await this.payments.refundOrder({
      purchaseId: order.purchaseId,
      orderId: order.id,
      amount: Money.of(order.totalMinor, order.currency),
    });

    await this.prisma.client.$transaction(async (tx) => {
      const now = this.clock.now();
      const { count } = await tx.order.updateMany({
        where: { id: orderId, status: 'pending_cancel' },
        data: { status: 'refunded', refundedAt: now },
      });
      if (count === 0) return; // a concurrent call finished first
      await tx.orderStatusHistory.create({
        data: { orderId, status: 'refunded', note: 'Money given back', at: now },
      });
      await this.outbox.append<OrderRefundedPayload>(tx, {
        type: ORDER_REFUNDED,
        aggregate: `order:${orderId}`,
        payload: cancellationPayload(order),
      });
    });
  }
}

function cancellationPayload(order: Order): OrderCancelledPayload {
  return {
    orderId: order.id,
    purchaseId: order.purchaseId,
    buyerId: order.buyerId,
    sellerId: order.sellerId,
    title: order.variationLabel ? `${order.title} (${order.variationLabel})` : order.title,
    quantity: order.quantity,
    ...orderAmounts(order),
    cancelledBy: order.cancelledBy as OrderCancelledPayload['cancelledBy'],
  };
}
