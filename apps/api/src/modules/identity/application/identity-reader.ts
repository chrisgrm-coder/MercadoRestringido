import { Injectable } from '@nestjs/common';
import type { AddressDto } from '@mr/contracts';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { toAddressDto } from './address.service.js';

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

  /** Each user's default address, if they have one. Server-side use: never send it to others. */
  async defaultAddresses(userIds: readonly string[]): Promise<Map<string, AddressDto>> {
    const rows = await this.prisma.client.address.findMany({
      where: { userId: { in: [...new Set(userIds)] }, isDefaultShipping: true },
    });
    return new Map(rows.map((row) => [row.userId, toAddressDto(row)]));
  }

  async contact(id: string): Promise<UserContact | null> {
    const user = await this.prisma.client.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, nickname: true },
    });
    return user ? { ...user, nickname: user.nickname ?? 'USER' } : null;
  }
}
