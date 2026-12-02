/**
 * Base seed (Phase 0): platform singletons only.
 * Business data (categories, demo users, listings) is added by later modules.
 * Deterministic and idempotent: safe to run many times.
 */
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { createPrismaClient } from '../src/client.js';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set');

const prisma = createPrismaClient(databaseUrl);

try {
  await prisma.simClock.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  console.log('Seed complete: platform.sim_clock initialised.');
} finally {
  await prisma.$disconnect();
}
