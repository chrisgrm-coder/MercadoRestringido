import { Injectable } from '@nestjs/common';
import type { Prisma } from '@mr/db';
import type { NotificationDto, NotificationsDto, NotificationsQuery } from '@mr/contracts';
import { Clock } from '../../../shared/clock/clock.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type { NotificationDraft } from '../domain/notification-rules.js';
import { NOTIFICATIONS_CHANNEL } from './notification-stream.js';

type Row = {
  id: string;
  type: string;
  params: Prisma.JsonValue;
  link: string;
  createdAt: Date;
  readAt: Date | null;
};

const toDto = (row: Row): NotificationDto =>
  ({
    id: row.id,
    type: row.type,
    params: row.params,
    link: row.link,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  }) as NotificationDto;

/** A user's notifications: written from domain events, read and marked from the bell. */
@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /**
   * Writes what one event means to each user, in the event's transaction. A repeat of the same
   * event writes nothing (one notification per event and user).
   */
  async record(tx: Tx, eventId: string, drafts: NotificationDraft[]): Promise<void> {
    if (drafts.length === 0) return;
    const createdAt = this.clock.now();
    await tx.notification.createMany({
      data: drafts.map(({ userId, type, params, link }) => ({
        userId,
        type,
        params: params as Prisma.InputJsonObject,
        link,
        eventId,
        createdAt,
      })),
      skipDuplicates: true,
    });
    for (const userId of new Set(drafts.map((draft) => draft.userId))) {
      await this.announce(tx, userId);
    }
  }

  async list(userId: string, query: NotificationsQuery): Promise<NotificationsDto> {
    const [rows, unread] = await Promise.all([
      this.prisma.client.notification.findMany({
        where: { userId, ...(query.cursor ? { id: { lt: query.cursor } } : {}) },
        orderBy: { id: 'desc' },
        take: query.limit + 1,
      }),
      this.unread(userId),
    ]);
    const page = rows.slice(0, query.limit);
    return {
      items: page.map(toDto),
      nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
      unread,
    };
  }

  unread(userId: string): Promise<number> {
    return this.prisma.client.notification.count({ where: { userId, readAt: null } });
  }

  /** Marks some of the user's own notifications as read; ids of others are ignored. */
  async markRead(userId: string, ids?: string[]): Promise<number> {
    return this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.notification.updateMany({
        where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
        data: { readAt: this.clock.now() },
      });
      // Other open tabs update their bell too.
      if (count > 0) await this.announce(tx, userId);
      return tx.notification.count({ where: { userId, readAt: null } });
    });
  }

  /** Delivered by PostgreSQL when the transaction commits (see NotificationStream). */
  private async announce(tx: Tx, userId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_notify(${NOTIFICATIONS_CHANNEL}, ${userId})`;
  }
}
