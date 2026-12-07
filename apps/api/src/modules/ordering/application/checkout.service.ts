import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CheckoutQuoteDto,
  OrderDto,
  PayOrderInput,
  PaymentResultDto,
  PlaceOrderInput,
} from '@mr/contracts';
import { Money, isCurrencyCode } from '@mr/money';
import { Clock } from '../../../shared/clock/clock.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { CatalogReader } from '../../catalog/index.js';
import { AddressService } from '../../identity/index.js';
import { PaymentService } from '../../payments/index.js';
import { canPay, type OrderStatus, priceOrder, statusAfterPayment } from '../domain/order.js';
import { orderNotFound, OrderQueryService } from './order-query.service.js';

export const ORDER_PAID = 'ordering.order_paid';

export interface OrderPaidPayload {
  orderId: string;
  buyerId: string;
  sellerId: string;
  title: string;
  quantity: number;
  total: { amount: string; currency: string };
}

/**
 * v0.1 checkout: buy one listing ("Buy now"), then pay it with a simulated card.
 *
 * Stock is reserved when the order is placed and given back if the payment is rejected;
 * a retry reserves it again. Payment approval, the sale count and the `order_paid` event
 * commit in one transaction.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly catalog: CatalogReader,
    private readonly addresses: AddressService,
    private readonly payments: PaymentService,
    private readonly orders: OrderQueryService,
  ) {}

  async quote(
    listingId: string,
    quantity: number,
    variationId?: string,
  ): Promise<CheckoutQuoteDto> {
    const listing = await this.catalog.purchasable(listingId, undefined, variationId);
    const pricing = priceOrder(listing.price, quantity);
    return {
      listingId: listing.id,
      variationId: listing.variation?.id ?? null,
      variationLabel: listing.variation?.label ?? null,
      title: listing.title,
      pictureUrl: listing.pictureUrl,
      quantity,
      availableQuantity: listing.availableQuantity,
      unitPrice: listing.price.toJSON(),
      subtotal: pricing.subtotal.toJSON(),
      shipping: pricing.shipping.toJSON(),
      total: pricing.total.toJSON(),
    };
  }

  async placeOrder(buyerId: string, input: PlaceOrderInput): Promise<OrderDto> {
    const address = input.addressId
      ? await this.addresses.get(buyerId, input.addressId)
      : await this.addresses.create(buyerId, input.newAddress!);
    const { isDefaultShipping: _default, ...shippingAddress } = address;

    const orderId = await this.prisma.client.$transaction(async (tx) => {
      const listing = await this.catalog.purchasable(input.listingId, tx, input.variationId);
      if (listing.sellerId === buyerId) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'cannot_buy_own_listing',
          'You cannot buy your own listing.',
        );
      }
      await this.catalog.reserveStock(tx, listing.id, input.quantity, listing.variation?.id);
      const pricing = priceOrder(listing.price, input.quantity);
      const now = this.clock.now();
      const order = await tx.order.create({
        data: {
          buyerId,
          sellerId: listing.sellerId,
          listingId: listing.id,
          variationId: listing.variation?.id ?? null,
          variationLabel: listing.variation?.label ?? null,
          status: 'pending_payment',
          title: listing.title,
          pictureUrl: listing.pictureUrl,
          unitPriceMinor: listing.price.amount,
          quantity: input.quantity,
          shippingMinor: pricing.shipping.amount,
          totalMinor: pricing.total.amount,
          currency: listing.price.currency,
          shippingAddress,
          createdAt: now,
          history: { create: { status: 'pending_payment', at: now } },
        },
        select: { id: true },
      });
      return order.id;
    });
    return this.orders.get(buyerId, orderId);
  }

  async pay(
    buyerId: string,
    orderId: string,
    card: PayOrderInput,
    idempotencyKey: string,
  ): Promise<PaymentResultDto> {
    const order = await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.order.findFirst({ where: { id: orderId, buyerId } });
      if (!row) throw orderNotFound();
      const status = row.status as OrderStatus;
      if (status === 'paid') return row; // a replayed request is answered below
      if (!canPay(status)) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'order_not_payable',
          'This order can no longer be paid.',
        );
      }
      if (status === 'payment_rejected') {
        // The stock went back when the last attempt failed: take it again before charging.
        await this.catalog.reserveStock(tx, row.listingId, row.quantity, row.variationId);
        await this.transition(tx, row.id, 'pending_payment', 'Payment retried');
      }
      return row;
    });

    if (order.status === 'paid') {
      // Only a replay of the request that paid it gets a success answer; never charge again.
      const previous = await this.payments.previousOutcome(order.id, buyerId, idempotencyKey);
      if (!previous) {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'order_already_paid',
          'This order is already paid.',
        );
      }
      return { ...previous, orderStatus: 'paid' };
    }

    if (!isCurrencyCode(order.currency)) throw new Error(`Unsupported currency ${order.currency}`);
    const outcome = await this.payments.chargeOrder({
      orderId: order.id,
      payerId: buyerId,
      amount: Money.of(order.totalMinor, order.currency),
      description: order.title,
      card: {
        number: card.cardNumber,
        holderName: card.holderName,
        expiry: card.expiry,
        securityCode: card.securityCode,
      },
      idempotencyKey,
    });

    const orderStatus = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
      // Apply the outcome once: a replay (or a retry after a crash) finds the order settled.
      if (current.status !== 'pending_payment') return current.status as OrderStatus;
      const next = statusAfterPayment(outcome.status);
      if (next === 'pending_payment') return next;
      const now = this.clock.now();
      if (next === 'paid') {
        await this.transition(tx, order.id, 'paid', 'Payment approved', { paidAt: now });
        await this.catalog.recordSale(tx, order.listingId, order.quantity, order.variationId);
        await this.outbox.append<OrderPaidPayload>(tx, {
          type: ORDER_PAID,
          aggregate: `order:${order.id}`,
          payload: {
            orderId: order.id,
            buyerId: order.buyerId,
            sellerId: order.sellerId,
            // The emails name what was bought, variation included.
            title: order.variationLabel ? `${order.title} (${order.variationLabel})` : order.title,
            quantity: order.quantity,
            total: { amount: order.totalMinor.toString(), currency: order.currency },
          },
        });
      } else {
        await this.transition(
          tx,
          order.id,
          'payment_rejected',
          `Payment rejected (${outcome.statusDetail ?? 'unknown reason'})`,
        );
        await this.catalog.releaseStock(tx, order.listingId, order.quantity, order.variationId);
      }
      return next;
    });

    return {
      paymentId: outcome.paymentId,
      status: outcome.status,
      statusDetail: outcome.statusDetail,
      orderStatus,
    };
  }

  private async transition(
    tx: Tx,
    orderId: string,
    status: OrderStatus,
    note: string,
    extra: { paidAt?: Date } = {},
  ): Promise<void> {
    await tx.order.update({
      where: { id: orderId },
      data: {
        status,
        ...extra,
        history: { create: { status, note, at: this.clock.now() } },
      },
    });
  }
}
