import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@mr/db';
import { ENV, type Env } from '../../config/env.js';

/**
 * Owns the process-wide Prisma client. Inject `PrismaService` and use `.client`.
 * Modules must only touch the tables of their own schema (enforced by review + lint).
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(@Inject(ENV) env: Env) {
    this.client = createPrismaClient(env.DATABASE_URL);
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
