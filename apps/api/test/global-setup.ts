import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

/**
 * Prepares the test database once per run: applies migrations, then empties every
 * application table so each run starts clean (pg-boss state included).
 */
export default async function setup(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL_TEST ?? 'postgresql://postgres:postgres@localhost:5432/mercado_test';
  const dbPackage = fileURLToPath(new URL('../../../packages/db', import.meta.url));

  execSync('pnpm exec prisma migrate deploy', {
    cwd: dbPackage,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(`
      TRUNCATE identity.users, identity.sessions, identity.accounts, identity.verifications,
               platform.outbox_events, platform.processed_events, platform.sim_clock CASCADE;
      DROP SCHEMA IF EXISTS pgboss CASCADE;
    `);
  } finally {
    await client.end();
  }
}
