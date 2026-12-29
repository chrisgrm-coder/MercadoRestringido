import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';

/** A pack (what one buyer bought from one seller in one purchase), for other modules. */
export interface PackFacts {
  packId: string;
  buyerId: string;
  sellerId: string;
  /** At least one of its orders was paid (cancelled later or not). */
  paid: boolean;
  items: { orderId: string; title: string; quantity: number }[];
}

/** Read-only facts about packs, for modules that reference them by id (e.g. messaging). */
@Injectable()
export class PackReader {
  constructor(private readonly prisma: PrismaService) {}

  async pack(packId: string): Promise<PackFacts | null> {
    const pack = await this.prisma.client.pack.findUnique({
      where: { id: packId },
      include: { orders: { orderBy: { id: 'asc' } } },
    });
    if (!pack) return null;
    return {
      packId: pack.id,
      buyerId: pack.buyerId,
      sellerId: pack.sellerId,
      paid: pack.orders.some((order) => order.paidAt !== null),
      items: pack.orders.map((order) => ({
        orderId: order.id,
        title: order.variationLabel ? `${order.title} (${order.variationLabel})` : order.title,
        quantity: order.quantity,
      })),
    };
  }
}
