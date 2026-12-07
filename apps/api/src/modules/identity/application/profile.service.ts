import { HttpStatus, Injectable } from '@nestjs/common';
import type { ProfileDto, UpdateProfileInput } from '@mr/contracts';
import { Prisma } from '@mr/db';
import { Clock } from '../../../shared/clock/clock.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { parseRoles } from '../domain/roles.js';

export const SELLER_ENABLED = 'identity.seller_enabled';
export interface SellerEnabledPayload {
  userId: string;
  nickname: string | null;
}

const PROFILE_SELECT = {
  id: true,
  name: true,
  email: true,
  emailVerified: true,
  nickname: true,
  phone: true,
  role: true,
  status: true,
  sellerSince: true,
} as const;

type ProfileRow = Prisma.UserGetPayload<{ select: typeof PROFILE_SELECT }>;

/** The signed-in user's own profile and seller mode. Every query is scoped to that user. */
@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
  ) {}

  async get(userId: string): Promise<ProfileDto> {
    return toDto(await this.find(this.prisma.client, userId));
  }

  async update(userId: string, input: UpdateProfileInput): Promise<ProfileDto> {
    try {
      const row = await this.prisma.client.user.update({
        where: { id: userId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.nickname !== undefined ? { nickname: input.nickname } : {}),
          // A new number is not verified yet (phone verification is simulated later).
          ...(input.phone !== undefined ? { phone: input.phone, phoneVerified: false } : {}),
        },
        select: PROFILE_SELECT,
      });
      return toDto(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'nickname_taken',
          'Another user already has this nickname.',
        );
      }
      throw error;
    }
  }

  /**
   * Seller mode: any active buyer can start selling. Idempotent: a second call returns the
   * profile unchanged and emits nothing.
   */
  async becomeSeller(userId: string): Promise<ProfileDto> {
    return this.prisma.client.$transaction(async (tx) => {
      const user = await this.find(tx, userId);
      const roles = parseRoles(user.role);
      if (roles.includes('seller')) return toDto(user);
      if (user.status !== 'active') {
        throw new DomainProblem(
          HttpStatus.FORBIDDEN,
          'account_not_active',
          'Only active accounts can sell.',
        );
      }
      const updated = await tx.user.update({
        where: { id: userId },
        data: { role: [...roles, 'seller'].join(','), sellerSince: this.clock.now() },
        select: PROFILE_SELECT,
      });
      await this.outbox.append<SellerEnabledPayload>(tx, {
        type: SELLER_ENABLED,
        aggregate: `user:${userId}`,
        payload: { userId, nickname: updated.nickname },
      });
      return toDto(updated);
    });
  }

  private async find(
    client: Prisma.TransactionClient | PrismaService['client'],
    userId: string,
  ): Promise<ProfileRow> {
    const row = await client.user.findUnique({ where: { id: userId }, select: PROFILE_SELECT });
    if (!row) throw new DomainProblem(HttpStatus.NOT_FOUND, 'user_not_found', 'User not found.');
    return row;
  }
}

function toDto(row: ProfileRow): ProfileDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: row.emailVerified,
    nickname: row.nickname,
    phone: row.phone,
    isSeller: parseRoles(row.role).includes('seller'),
    sellerSince: row.sellerSince?.toISOString() ?? null,
  };
}
