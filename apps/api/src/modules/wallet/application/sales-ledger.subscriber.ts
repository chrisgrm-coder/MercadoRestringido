import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Money } from '@mr/money';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  type MoneyPayload,
  ORDER_PAID,
  ORDER_REFUNDED,
  type OrderPaidPayload,
} from '../../ordering/index.js';
import { type OrderMoney, refundLines, saleLines } from '../domain/ledger.js';
import { LedgerService } from './ledger.service.js';

/**
 * Books every sale and every refund in the ledger, from the ordering events. Idempotent twice
 * over: the bus records processed events, and the ledger holds one transaction per order and
 * type.
 */
@Injectable()
export class SalesLedgerSubscriber implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe<OrderPaidPayload>(ORDER_PAID, 'wallet.book_sale', async (event) => {
      const order = event.payload;
      await this.prisma.client.$transaction((tx) =>
        this.ledger.post(tx, {
          type: 'sale',
          reference: order.orderId,
          description: `${order.quantity} × ${order.title}`,
          lines: saleLines(orderMoney(order)),
        }),
      );
    });
    this.bus.subscribe<OrderPaidPayload>(ORDER_REFUNDED, 'wallet.book_refund', async (event) => {
      const order = event.payload;
      await this.prisma.client.$transaction((tx) =>
        this.ledger.post(tx, {
          type: 'refund',
          reference: order.orderId,
          description: `${order.quantity} × ${order.title}`,
          lines: refundLines(orderMoney(order)),
        }),
      );
    });
  }
}

function orderMoney(order: OrderPaidPayload): OrderMoney {
  const money = (value: MoneyPayload) =>
    Money.fromJSON(value as Parameters<typeof Money.fromJSON>[0]);
  return {
    sellerId: order.sellerId,
    total: money(order.total),
    subtotal: money(order.subtotal),
    shipping: money(order.shipping),
    saleFee: money(order.saleFee),
    // Events written before v0.5 block C do not carry it.
    sellerShipping: order.sellerShipping
      ? money(order.sellerShipping)
      : Money.zero(money(order.total).currency),
  };
}
