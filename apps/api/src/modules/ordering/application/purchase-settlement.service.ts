import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { PurchaseStatus } from '@mr/contracts';
import { Clock } from '../../../shared/clock/clock.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type { ShippingZone } from '../../../shared/site/colombia.js';
import { CatalogReader } from '../../catalog/index.js';
import {
  PAYMENT_UPDATED,
  type PaymentOutcome,
  PaymentService,
  type PaymentUpdatedPayload,
} from '../../payments/index.js';
import { type AddressSnapshot, ShipmentService } from '../../shipping/index.js';
import { chargeInFlight, orderStatusFor } from '../domain/purchase.js';
import { CartService } from './cart.service.js';
import { purchaseNotFound } from './order-query.service.js';
import {
  ORDER_PAID,
  type OrderPaidPayload,
  PURCHASE_PAID,
  type PurchasePaidPayload,
} from './ordering-events.js';
import { type LockedPurchase, lineKey, lockPurchase } from './purchase-lock.js';

/**
 * Applies what the PSP decided to a purchase, exactly once, whichever way the news arrives: the
 * charge's own answer, the webhook of a pending payment, or asking the PSP about a charge whose
 * answer was lost. Approval, the sales count, the packages, the cart clean-up and the paid
 * events commit together.
 */
@Injectable()
export class PurchaseSettlementService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly catalog: CatalogReader,
    private readonly payments: PaymentService,
    private readonly carts: CartService,
    private readonly shipments: ShipmentService,
    private readonly bus: EventBus,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe<PaymentUpdatedPayload>(
      PAYMENT_UPDATED,
      'ordering.settle_notified_payment',
      (event) => this.settleNotified(event.payload),
    );
  }

  /**
   * Asks the PSP about a charge whose answer was lost and applies it. It takes the purchase like
   * a payment attempt does, so it never overlaps one. Null when another attempt is running, the
   * purchase is already settled or there is no news; throws if the PSP is down. A charge the PSP
   * never received is given up once the reservation is over, or sooner with `giveUp`.
   */
  async recover(
    buyerId: string,
    purchaseId: string,
    options: { giveUp?: boolean } = {},
  ): Promise<PurchaseStatus | null> {
    const taken = await this.prisma.client.$transaction(async (tx) => {
      const row = await lockPurchase(tx, purchaseId, buyerId);
      if (row?.status !== 'pending_payment' || chargeInFlight(row.chargingSince, row.dbNow)) {
        return null;
      }
      await tx.purchase.update({
        where: { id: purchaseId },
        data: { chargingSince: row.dbNow },
      });
      return { token: row.dbNow, due: row.expiresAt <= this.clock.now() };
    });
    if (!taken) return null;
    try {
      const outcome = await this.payments.recoverCharge(purchaseId, {
        giveUp: options.giveUp ?? taken.due,
      });
      return outcome && (await this.settle(buyerId, purchaseId, taken.token, outcome));
    } finally {
      // Settling already let go of it; this is for no news and for a PSP that is down.
      await this.prisma.client.purchase.updateMany({
        where: { id: purchaseId, chargingSince: taken.token },
        data: { chargingSince: null },
      });
    }
  }

  /** Applies a charge outcome, once, if this attempt still owns the purchase. */
  async settle(
    buyerId: string,
    purchaseId: string,
    token: Date,
    outcome: PaymentOutcome,
  ): Promise<PurchaseStatus> {
    return this.prisma.client.$transaction(async (tx) => {
      const row = await lockPurchase(tx, purchaseId, buyerId);
      if (!row) throw purchaseNotFound();
      const owned = row.chargingSince?.getTime() === token.getTime();
      if (!owned || row.status !== 'pending_payment') return row.status as PurchaseStatus;

      // A webhook may have settled a pending charge before its answer got here.
      const current = await this.payments.currentStatus(outcome.paymentId);
      const status = current === 'processing' ? outcome.status : current;
      if (status === 'approved') return this.markPaid(tx, row);
      if (status === 'rejected') return this.markRejected(tx, row, outcome.statusDetail);

      await tx.purchase.update({
        where: { id: purchaseId },
        data: { status: 'payment_pending', chargingSince: null },
      });
      await this.setOrders(
        tx,
        purchaseId,
        'payment_pending',
        `Payment pending (${outcome.statusDetail ?? 'waiting for the provider'})`,
      );
      return 'payment_pending';
    });
  }

  /** The PSP settled a pending payment (its webhook): apply it, once. */
  private async settleNotified(payload: PaymentUpdatedPayload): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      const row = await lockPurchase(tx, payload.purchaseId, payload.payerId);
      // Anything else was already settled (the charge's own answer, or a repeated event).
      if (!row || row.status !== 'payment_pending') return;
      if (payload.status === 'approved') await this.markPaid(tx, row);
      else await this.markRejected(tx, row, payload.statusDetail);
    });
  }

  /** The stock stays reserved until the purchase expires: the buyer may retry. */
  private async markRejected(
    tx: Tx,
    row: LockedPurchase,
    statusDetail: string | null,
  ): Promise<PurchaseStatus> {
    await tx.purchase.update({
      where: { id: row.id },
      data: { status: 'payment_rejected', chargingSince: null },
    });
    await this.setOrders(
      tx,
      row.id,
      'payment_rejected',
      `Payment rejected (${statusDetail ?? 'unknown reason'})`,
    );
    return 'payment_rejected';
  }

  private async markPaid(tx: Tx, row: LockedPurchase): Promise<PurchaseStatus> {
    const purchaseId = row.id;
    const buyerId = row.buyerId;
    const now = this.clock.now();
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { status: 'paid', paidAt: now, chargingSince: null },
    });
    const orders = await tx.order.findMany({
      where: { purchaseId },
      orderBy: { createdAt: 'asc' },
    });
    for (const order of [...orders].sort((a, b) => lineKey(a).localeCompare(lineKey(b)))) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'paid',
          paidAt: now,
          history: { create: { status: 'paid', note: 'Payment approved', at: now } },
        },
      });
      await this.catalog.recordSale(tx, order.listingId, order.quantity, order.variationId);
    }
    const titled = orders.map((order) => ({
      order,
      // The emails name what was bought, variation included.
      title: order.variationLabel ? `${order.title} (${order.variationLabel})` : order.title,
    }));
    for (const { order, title } of titled) {
      await this.outbox.append<OrderPaidPayload>(tx, {
        type: ORDER_PAID,
        aggregate: `order:${order.id}`,
        payload: {
          orderId: order.id,
          purchaseId,
          buyerId,
          sellerId: order.sellerId,
          title,
          quantity: order.quantity,
          ...orderAmounts(order),
        },
      });
    }
    await this.openShipments(tx, purchaseId, titled);
    await this.outbox.append<PurchasePaidPayload>(tx, {
      type: PURCHASE_PAID,
      aggregate: `purchase:${purchaseId}`,
      payload: {
        purchaseId,
        buyerId,
        total: { amount: row.totalMinor.toString(), currency: row.currency },
        items: titled.map(({ order, title }) => ({
          orderId: order.id,
          sellerId: order.sellerId,
          title,
          quantity: order.quantity,
        })),
      },
    });
    if (row.source === 'cart') {
      await this.carts.removePurchased(tx, buyerId, orders);
    }
    return 'paid';
  }

  /** One package per pack, in the same transaction as the payment. */
  private async openShipments(
    tx: Tx,
    purchaseId: string,
    orders: { order: { id: string; packId: string; quantity: number }; title: string }[],
  ): Promise<void> {
    const purchase = await tx.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      include: { packs: { orderBy: { id: 'asc' } } },
    });
    for (const pack of purchase.packs) {
      await this.shipments.create(tx, {
        packId: pack.id,
        purchaseId,
        buyerId: pack.buyerId,
        sellerId: pack.sellerId,
        zone: pack.shippingZone as ShippingZone,
        destination: purchase.shippingAddress as unknown as AddressSnapshot,
        items: orders
          .filter(({ order }) => order.packId === pack.id)
          .map(({ order, title }) => ({ orderId: order.id, title, quantity: order.quantity })),
      });
    }
  }

  async setOrders(tx: Tx, purchaseId: string, status: PurchaseStatus, note: string): Promise<void> {
    const orderStatus = orderStatusFor(status);
    const orders = await tx.order.findMany({ where: { purchaseId }, select: { id: true } });
    for (const { id } of orders) {
      await tx.order.update({
        where: { id },
        data: {
          status: orderStatus,
          history: { create: { status: orderStatus, note, at: this.clock.now() } },
        },
      });
    }
  }
}

/** The amounts an order event carries, from the order's snapshot. */
export function orderAmounts(order: {
  unitPriceMinor: bigint;
  quantity: number;
  shippingMinor: bigint;
  totalMinor: bigint;
  saleFeeMinor: bigint;
  sellerShippingMinor: bigint;
  currency: string;
}): Pick<OrderPaidPayload, 'total' | 'subtotal' | 'shipping' | 'saleFee' | 'sellerShipping'> {
  const money = (amount: bigint) => ({ amount: amount.toString(), currency: order.currency });
  return {
    total: money(order.totalMinor),
    subtotal: money(order.unitPriceMinor * BigInt(order.quantity)),
    shipping: money(order.shippingMinor),
    saleFee: money(order.saleFeeMinor),
    sellerShipping: money(order.sellerShippingMinor),
  };
}
