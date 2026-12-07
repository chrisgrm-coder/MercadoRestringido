import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vitest/config';

// Tests run against the dedicated test database, with in-memory email.
const rootEnvFile = new URL('../../.env', import.meta.url);
const rootEnv = existsSync(rootEnvFile) ? parseEnv(readFileSync(rootEnvFile, 'utf8')) : {};
const testDatabaseUrl =
  process.env.DATABASE_URL_TEST ??
  rootEnv.DATABASE_URL_TEST ??
  'postgresql://postgres:postgres@localhost:5432/mercado_test';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    env: {
      ...rootEnv,
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      MAIL_TRANSPORT: 'memory',
      // The PostgreSQL search projection needs no extra service; the Meilisearch adapter has
      // its own integration test on a separate index.
      SEARCH_BACKEND: 'postgres',
      SEARCH_INDEX: 'listings_test',
      FAKE_PSP_URL: 'http://127.0.0.1:4199',
      // Uploaded pictures go to a throwaway folder, not the repository's storage/.
      STORAGE_DIR: join(tmpdir(), 'mercado-restringido-test-storage'),
      RUN_WORKERS: 'true',
      ENABLE_DEV_TOOLS: 'true',
      LOG_LEVEL: 'silent',
      BETTER_AUTH_SECRET:
        rootEnv.BETTER_AUTH_SECRET ?? 'test-secret-0123456789abcdef0123456789abcdef',
      BETTER_AUTH_URL: rootEnv.BETTER_AUTH_URL ?? 'http://localhost:3000',
    },
    // Integration tests share one test database: run files sequentially.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
