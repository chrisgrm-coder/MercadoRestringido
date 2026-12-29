import { HttpStatus, Injectable } from '@nestjs/common';
import type { ConversationDto, MessageDto } from '@mr/contracts';
import type { Message } from '@mr/db';
import { Clock } from '../../../shared/clock/clock.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { maskContactInfo } from '../../../shared/moderation/contact-info.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { type PackFacts, PackReader } from '../../ordering/index.js';
import { MESSAGE_SENT, type MessageSentPayload } from './messaging-events.js';

/** Latest messages returned; a post-sale conversation rarely gets near it. */
const HISTORY_LIMIT = 200;

const toDto = (row: Message, userId: string): MessageDto => ({
  id: row.id,
  mine: row.senderId === userId,
  text: row.text,
  masked: row.masked,
  createdAt: row.createdAt.toISOString(),
  readAt: row.readAt?.toISOString() ?? null,
});

/** Messages between the buyer and the seller of a pack, after it was paid. */
@Injectable()
export class ConversationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly packs: PackReader,
    private readonly outbox: OutboxService,
    private readonly clock: Clock,
  ) {}

  /** The conversation of a pack. Reading it marks what the other side wrote as read. */
  async conversation(userId: string, packId: string): Promise<ConversationDto> {
    await this.partyOf(userId, packId);
    await this.prisma.client.message.updateMany({
      where: { packId, recipientId: userId, readAt: null },
      data: { readAt: this.clock.now() },
    });
    const rows = await this.prisma.client.message.findMany({
      where: { packId },
      orderBy: { id: 'desc' },
      take: HISTORY_LIMIT,
    });
    return { packId, messages: rows.reverse().map((row) => toDto(row, userId)) };
  }

  async send(userId: string, packId: string, text: string): Promise<MessageDto> {
    const pack = await this.partyOf(userId, packId);
    if (!pack.paid) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'pack_not_paid',
        'Messages open once the purchase is paid.',
      );
    }
    const from = userId === pack.buyerId ? 'buyer' : 'seller';
    const recipientId = from === 'buyer' ? pack.sellerId : pack.buyerId;
    const clean = maskContactInfo(text);
    const [first] = pack.items;
    const row = await this.prisma.client.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          packId,
          senderId: userId,
          recipientId,
          text: clean.text,
          masked: clean.masked,
          createdAt: this.clock.now(),
        },
      });
      await this.outbox.append<MessageSentPayload>(tx, {
        type: MESSAGE_SENT,
        aggregate: packId,
        payload: {
          messageId: message.id,
          packId,
          senderId: userId,
          recipientId,
          from,
          title: first!.title,
          count: pack.items.length,
          orderId: first!.orderId,
          text: message.text,
        },
      });
      return message;
    });
    return toDto(row, userId);
  }

  /** The pack, if the user bought or sold it; anyone else gets 404, as if it did not exist. */
  private async partyOf(userId: string, packId: string): Promise<PackFacts> {
    const pack = await this.packs.pack(packId);
    if (!pack || (pack.buyerId !== userId && pack.sellerId !== userId)) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'pack_not_found', 'Pack not found.');
    }
    return pack;
  }
}
