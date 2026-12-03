import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';

export interface PublicProfile {
  id: string;
  nickname: string;
}

export interface UserContact {
  id: string;
  name: string;
  email: string;
  nickname: string;
}

/**
 * Read-only identity queries for other modules (exported through index.ts).
 * Public profiles expose only the nickname; contact data is for server-side use
 * (emails) and must never be sent to other users.
 */
@Injectable()
export class IdentityReader {
  constructor(private readonly prisma: PrismaService) {}

  async publicProfiles(ids: readonly string[]): Promise<Map<string, PublicProfile>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.client.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, nickname: true },
    });
    return new Map(users.map((u) => [u.id, { id: u.id, nickname: u.nickname ?? 'USER' }]));
  }

  async contact(id: string): Promise<UserContact | null> {
    const user = await this.prisma.client.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, nickname: true },
    });
    return user ? { ...user, nickname: user.nickname ?? 'USER' } : null;
  }
}
