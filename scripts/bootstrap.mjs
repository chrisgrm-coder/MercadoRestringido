// One-time (and idempotent) project setup.
// Usage: pnpm install && pnpm bootstrap
//  1. creates .env from .env.example
//  2. downloads Meilisearch + Mailpit into .tools/
//  3. checks PostgreSQL and creates the dev/test databases if missing
//  4. applies migrations to both databases and seeds the dev database
//  5. builds the shared packages
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { installTools } from './install-tools.mjs';
import { ROOT } from './tools.mjs';

const run = (command, env = {}) =>
  execSync(command, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });

const envFile = join(ROOT, '.env');
if (!existsSync(envFile)) {
  copyFileSync(join(ROOT, '.env.example'), envFile);
  console.log('Created .env from .env.example');
}
process.loadEnvFile(envFile);

await installTools();

async function ensureDatabase(url) {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });
  try {
    await client.connect();
  } catch (error) {
    console.error(`\nCannot reach PostgreSQL at ${admin.host}: ${error.message}`);
    console.error(
      'Install/start PostgreSQL 18 (see README) or run: docker compose -f infra/docker-compose.yml up -d\n',
    );
    process.exit(1);
  }
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (exists.rowCount === 0) {
    await client.query(`CREATE DATABASE "${name.replace(/"/g, '')}"`);
    console.log(`Created database ${name}`);
  }
  await client.end();
}

await ensureDatabase(process.env.DATABASE_URL);
await ensureDatabase(process.env.DATABASE_URL_TEST);

run('pnpm --filter @mr/db exec prisma migrate deploy');
run('pnpm --filter @mr/db exec prisma migrate deploy', {
  DATABASE_URL: process.env.DATABASE_URL_TEST,
});
run('pnpm --filter @mr/db seed');
run('pnpm turbo run build --filter=./packages/*');
run('pnpm --filter @mr/api seed:demo');

console.log('\nAll set. Start everything with: pnpm dev');
console.log('  Web          http://localhost:3000');
console.log('  API + docs   http://localhost:4000/docs');
console.log('  Fake PSP     http://localhost:4100');
console.log('  Mailpit      http://localhost:8025');
console.log('  Meilisearch  http://localhost:7700');
