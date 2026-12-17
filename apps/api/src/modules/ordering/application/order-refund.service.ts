import { HttpStatus, Injectable } from '@nestjs/common';
import type { OrderDto } from '@mr/contracts';
import { isCurrencyCode, Money } from '@mr/money';
import { Clock } from '../../../shared/clock/clock.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { CatalogReader } from '../../catalog/index.js';
import { PaymentService } from '../../payments/index.js';
import { ShipmentService } from '../../shipping/index.js';
import { orderNotFound, OrderQueryService } from './order-query.service.js';
import { ORDER_REFUNDED, type OrderRefundedPayload } from './ordering-events.js';
import { orderAmounts } from './purchase.service.js';

/**
 * A seller cancels a paid sale, while they still have the package, and the buyer gets the whole order back (shipping included).
 *
 * 1. The PSP refunds the order's total on the purchase's payment: once per order, whatever
 *    retries or concurrent clicks happen (see PaymentService.refundOrder).
 * 2. Then, under a row lock, the order becomes `refunded`, its units go back on sale, the
 *    sale stops counting, and `ordering.order_refunded` is emitted (the wallet reverses the
 *    sale; the buyer is told by e-mail).
 *
 * If the process stops between both steps, the order stays `paid` with the money already
 * refunded; refunding again finishes step 2 without refunding twice.
 */
@Injectable()
export class OrderRefundService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly catalog: CatalogReader,
    private readonly payments: PaymentService,
    private readonly orders: OrderQueryService,
    private readonly shipments: ShipmentService,
  ) {}

  async refund(sellerId: string, orderId: string): Promise<OrderDto> {
    const order = await this.prisma.client.order.findFirst({ where: { id: orderId, sellerId } });
    if (!order) throw orderNotFound();
    if (order.status === 'refunded') return this.orders.get(sellerId, orderId);
    if (order.status !== 'paid') {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'order_not_refundable',
        'Only paid orders can be cancelled and refunded.',
      );
    }
    await this.shipments.assertNotDispatched(order.packId);
    if (!isCurrencyCode(order.currency)) throw new Error(`Unsupported currency ${order.currency}`);

    await this.payments.refundOrder({
      purchaseId: order.purchaseId,
      orderId: order.id,
      amount: Money.of(order.totalMinor, order.currency),
    });

    await this.prisma.client.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      if (locked?.status !== 'paid') return; // a concurrent refund finished first
      const now = this.clock.now();
      await tx.order.update({
        where: { id: orderId },
        data: {
          status: 'refunded',
          refundedAt: now,
          history: {
            create: { status: 'refunded', note: 'Sale cancelled by the seller, refunded', at: now },
          },
        },
      });
      await this.shipments.removeOrder(tx, order.packId, order.id);
      await this.catalog.releaseStock(tx, order.listingId, order.quantity, order.variationId);
      await this.catalog.unrecordSale(tx, order.listingId, order.quantity, order.variationId);
      await this.outbox.append<OrderRefundedPayload>(tx, {
        type: ORDER_REFUNDED,
        aggregate: `order:${order.id}`,
        payload: {
          orderId: order.id,
          purchaseId: order.purchaseId,
          buyerId: order.buyerId,
          sellerId: order.sellerId,
          title: order.variationLabel ? `${order.title} (${order.variationLabel})` : order.title,
          quantity: order.quantity,
          ...orderAmounts(order),
        },
      });
    });
    return this.orders.get(sellerId, orderId);
  }
}
