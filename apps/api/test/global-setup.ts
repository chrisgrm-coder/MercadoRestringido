import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildServer } from '@mr/fake-psp/server';
import pg from 'pg';

/** Port of the in-process fake PSP used by the integration tests (see vitest.config.ts). */
export const TEST_FAKE_PSP_PORT = 4199;

/**
 * Prepares the test run once: applies migrations, empties every application table so each
 * run starts clean (pg-boss state included), and starts the fake PSP. Returns the teardown.
 */
export default async function setup(): Promise<() => Promise<void>> {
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
               identity.addresses, catalog.listing_pictures, catalog.listing_attributes,
               catalog.listing_variations, catalog.listings, catalog.category_attributes,
               catalog.attributes, catalog.categories,
               ordering.order_status_history, ordering.orders, payments.payments,
               payments.refunds, shipping.shipment_events, shipping.shipments, wallet.ledger_entries, wallet.ledger_transactions,
               wallet.releases, wallet.bank_accounts, wallet.withdrawals,
               search.listing_documents, questions.questions, notifications.notifications, messaging.messages,
               platform.outbox_events, platform.processed_events, platform.sim_clock CASCADE;
      DROP SCHEMA IF EXISTS pgboss CASCADE;
    `);
  } finally {
    await client.end();
  }

  // CONT stays pending until a test resolves it; tests deliver the webhooks themselves.
  const psp = buildServer({ logger: false, pendingResolveMs: null });
  await psp.listen({ port: TEST_FAKE_PSP_PORT, host: '127.0.0.1' });
  return async () => {
    await psp.close();
  };
}
