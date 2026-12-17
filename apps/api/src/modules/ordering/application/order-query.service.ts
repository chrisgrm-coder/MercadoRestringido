import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CancellationReason,
  CancelledBy,
  OrderDto,
  OrderFilter,
  OrderListDto,
  OrderStatus,
  PurchaseDto,
  PurchaseStatus,
  ShipmentDto,
} from '@mr/contracts';
import type { Order, OrderStatusHistory, Prisma } from '@mr/db';
import { Money, isCurrencyCode } from '@mr/money';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import type { ShippingZone } from '../../../shared/site/colombia.js';
import { deliveryEstimate } from '../../../shared/site/shipping.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { IdentityReader } from '../../identity/index.js';
import { ShipmentService } from '../../shipping/index.js';
import { installmentOptions } from '../domain/purchase.js';

/** Latest orders shown; there is no paging yet. */
const LIST_LIMIT = 100;

type OrderRow = Order & { history?: OrderStatusHistory[] };

/** Orders and purchases as seen by their buyer (or, for orders, their seller). Others get 404. */
@Injectable()
export class OrderQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityReader,
    private readonly shipments: ShipmentService,
  ) {}

  async list(
    userId: string,
    role: 'buyer' | 'seller',
    filter?: OrderFilter,
  ): Promise<OrderListDto> {
    const rows = await this.prisma.client.order.findMany({
      where: {
        ...(role === 'buyer' ? { buyerId: userId } : { sellerId: userId }),
        ...(filter ? await this.whereFilter(userId, role, filter) : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
    });
    const profiles = await this.identity.publicProfiles(
      rows.flatMap((r) => [r.buyerId, r.sellerId]),
    );
    const shipments = await this.shipments.byPack(rows.map((r) => r.packId));
    return {
      items: rows.map((row) => {
        const {
          history: _history,
          shippingAddress: _address,
          ...summary
        } = toDto(row, profiles, shipments.get(row.packId), userId);
        return summary;
      }),
    };
  }

  /** A package's status applies to its orders, except the ones cancelled out of it. */
  private async whereFilter(
    userId: string,
    role: 'buyer' | 'seller',
    filter: OrderFilter,
  ): Promise<Prisma.OrderWhereInput> {
    if (filter === 'cancelled') {
      return { status: { in: ['cancelled', 'pending_cancel', 'refunded'] } };
    }
    const packIds = await this.shipments.recentPacks(
      userId,
      role,
      filter === 'preparing' ? ['handling', 'ready_to_ship'] : [filter],
      LIST_LIMIT,
    );
    return { status: 'paid', packId: { in: packIds } };
  }

  async get(userId: string, orderId: string): Promise<OrderDto> {
    const row = await this.prisma.client.order.findFirst({
      where: { id: orderId, OR: [{ buyerId: userId }, { sellerId: userId }] },
      include: { history: { orderBy: { at: 'asc' } } },
    });
    if (!row) throw orderNotFound();
    const profiles = await this.identity.publicProfiles([row.buyerId, row.sellerId]);
    const shipments = await this.shipments.byPack([row.packId]);
    return toDto(row, profiles, shipments.get(row.packId), userId);
  }

  getPurchase(buyerId: string, purchaseId: string): Promise<PurchaseDto> {
    return loadPurchase(this.prisma, this.identity, buyerId, purchaseId);
  }
}

/** A purchase of this buyer, with its packs and orders. */
export async function loadPurchase(
  prisma: PrismaService,
  identity: IdentityReader,
  buyerId: string,
  purchaseId: string,
): Promise<PurchaseDto> {
  const row = await prisma.client.purchase.findFirst({
    where: { id: purchaseId, buyerId },
    include: {
      packs: { orderBy: { createdAt: 'asc' }, include: { orders: { orderBy: { id: 'asc' } } } },
    },
  });
  if (!row) throw purchaseNotFound();
  const sellers = await identity.publicProfiles(row.packs.map((p) => p.sellerId));
  return {
    id: row.id,
    status: row.status as PurchaseStatus,
    source: row.source as PurchaseDto['source'],
    subtotal: money(row.subtotalMinor, row.currency),
    shipping: money(row.shippingMinor, row.currency),
    total: money(row.totalMinor, row.currency),
    shippingAddress: row.shippingAddress as PurchaseDto['shippingAddress'],
    expiresAt: row.expiresAt.toISOString(),
    installmentOptions: installmentOptionsOf(row.totalMinor, row.currency, row.maxInstallments),
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    packs: row.packs.map((pack) => ({
      id: pack.id,
      seller: sellers.get(pack.sellerId) ?? { id: pack.sellerId, nickname: 'USER' },
      subtotal: money(pack.subtotalMinor, pack.currency),
      shipping: money(pack.shippingMinor, pack.currency),
      total: money(pack.totalMinor, pack.currency),
      estimatedDelivery: deliveryEstimate(
        row.createdAt,
        pack.shippingZone as ShippingZone,
      ).toISOString(),
      orders: pack.orders.map((order) => ({
        id: order.id,
        status: order.status as OrderStatus,
        listingId: order.listingId,
        title: order.title,
        variationLabel: order.variationLabel,
        pictureUrl: order.pictureUrl,
        quantity: order.quantity,
        unitPrice: money(order.unitPriceMinor, order.currency),
        shipping: money(order.shippingMinor, order.currency),
        total: money(order.totalMinor, order.currency),
      })),
    })),
  };
}

export function purchaseNotFound(): DomainProblem {
  return new DomainProblem(HttpStatus.NOT_FOUND, 'purchase_not_found', 'Purchase not found.');
}

export function orderNotFound(): DomainProblem {
  return new DomainProblem(HttpStatus.NOT_FOUND, 'order_not_found', 'Order not found.');
}

function installmentOptionsOf(totalMinor: bigint, currency: string, max: number) {
  if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
  return installmentOptions(Money.of(totalMinor, currency), max).map((option) => ({
    count: option.count,
    amount: option.amount.toJSON(),
  }));
}

function money(minor: bigint, currency: string) {
  if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
  return Money.of(minor, currency).toJSON();
}

function toDto(
  row: OrderRow,
  profiles: Map<string, { id: string; nickname: string }>,
  shipment: ShipmentDto | undefined,
  viewerId: string,
): OrderDto {
  const profile = (id: string) => profiles.get(id) ?? { id, nickname: 'USER' };
  return {
    id: row.id,
    purchaseId: row.purchaseId,
    packId: row.packId,
    status: row.status as OrderStatus,
    listingId: row.listingId,
    title: row.title,
    variationLabel: row.variationLabel,
    pictureUrl: row.pictureUrl,
    quantity: row.quantity,
    unitPrice: money(row.unitPriceMinor, row.currency),
    shipping: money(row.shippingMinor, row.currency),
    total: money(row.totalMinor, row.currency),
    // The fee and free shipping are between the seller and the marketplace.
    saleFee: viewerId === row.sellerId ? money(row.saleFeeMinor, row.currency) : null,
    sellerShipping: viewerId === row.sellerId ? money(row.sellerShippingMinor, row.currency) : null,
    shippingAddress: row.shippingAddress as OrderDto['shippingAddress'],
    // A cancelled order is out of its package, which may go on with the others.
    shipment: row.status === 'paid' ? (shipment ?? null) : null,
    buyer: profile(row.buyerId),
    seller: profile(row.sellerId),
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    refundedAt: row.refundedAt?.toISOString() ?? null,
    cancellation:
      row.cancelledBy && row.cancelledAt
        ? {
            by: row.cancelledBy as CancelledBy,
            reason: row.cancelReason as CancellationReason | null,
            at: row.cancelledAt.toISOString(),
          }
        : null,
    history: (row.history ?? []).map((h) => ({
      status: h.status as OrderStatus,
      note: h.note,
      at: h.at.toISOString(),
    })),
  };
}
