import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { LOCALES } from '../shared/i18n/emails.js';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

/** Every environment variable the API reads, validated once at startup. */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url(),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_URL: z.url().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RUN_WORKERS: booleanString.default(true),
  ENABLE_DEV_TOOLS: booleanString.default(false),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  BETTER_AUTH_URL: z.url(),
  /** `smtp` sends to Mailpit; `memory` keeps emails in-process (tests). */
  MAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('smtp'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  MAIL_FROM: z.string().default('MercadoRestringido <no-reply@mercado-restringido.local>'),
  /** `meilisearch` (default) or `postgres`, a fallback that needs no extra service. */
  SEARCH_BACKEND: z.enum(['meilisearch', 'postgres']).default('meilisearch'),
  MEILI_URL: z.url().default('http://localhost:7700'),
  MEILI_MASTER_KEY: z.string().optional(),
  /** Meilisearch index name (tests use their own). */
  SEARCH_INDEX: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .default('listings'),
  /**
   * Where uploaded and seeded files live (served at /api/files/). Defaults to the repository's
   * git-ignored storage/ folder; tests point it at a temporary folder.
   */
  STORAGE_DIR: z.string().min(1).optional(),
  /** How long placing a purchase reserves its stock while it waits for payment (simulated time). */
  CHECKOUT_RESERVATION_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
  /** Days after a delivery until the seller can withdraw its money (simulated time). */
  MONEY_RELEASE_DAYS: z.coerce.number().int().min(0).max(60).default(3),
  /** Base URL of the simulated payment provider (apps/fake-psp). */
  FAKE_PSP_URL: z.url().default('http://127.0.0.1:4100'),
  /** Shared with the fake PSP: verifies the `x-signature` of its webhooks. */
  FAKE_PSP_WEBHOOK_SECRET: z.string().min(16).default('dev-webhook-secret-change-me'),
  /** The site works like one Mercado Libre country site: one currency, language and country. */
  SITE_CURRENCY: z.enum(['ARS', 'MXN', 'USD', 'BRL', 'CLP', 'COP']).default('COP'),
  SITE_LOCALE: z.enum(LOCALES).default('es-CO'),
  /** ISO 3166-1 alpha-2 country of the site, stored on new addresses. */
  SITE_COUNTRY: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default('CO'),
});

export type Env = z.infer<typeof EnvSchema>;

/** Absolute storage folder, always ending in a path separator. */
export function storageDir(env: Pick<Env, 'STORAGE_DIR'>): string {
  const dir = env.STORAGE_DIR
    ? resolve(env.STORAGE_DIR)
    : fileURLToPath(new URL('../../../../storage/', import.meta.url));
  return dir.endsWith(sep) ? dir : dir + sep;
}

/** DI token for the validated environment. */
export const ENV = Symbol('ENV');

/** Loads the repository-root `.env` (if present) into `process.env`. Real env vars win. */
export function loadDotEnv(): void {
  const path = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }
  return result.data;
}
