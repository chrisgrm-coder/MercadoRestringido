// Runs the local infrastructure services in the foreground: Mailpit and Meilisearch.
// PostgreSQL runs as a native OS service (or via infra/docker-compose.yml).
// Usage: pnpm services   (also started by `pnpm dev`)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { MAILPIT, MEILISEARCH, ROOT, TOOLS_DIR } from './tools.mjs';

const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.end();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

const children = [];

async function start(name, binary, args, port) {
  if (await isPortOpen(port)) {
    console.log(`[${name}] port ${port} already in use, assuming it is running.`);
    return;
  }
  if (!existsSync(binary)) {
    console.error(`[${name}] missing ${binary}. Run "pnpm tools:install" first.`);
    process.exitCode = 1;
    return;
  }
  const child = spawn(binary, args, { cwd: TOOLS_DIR, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split(/\r?\n/)
      .filter(Boolean)
      .forEach((line) => console.log(`[${name}] ${line}`));
  child.stdout.on('data', prefix);
  child.stderr.on('data', prefix);
  child.on('exit', (code) => console.log(`[${name}] exited with code ${code}`));
  children.push(child);
}

if (!(await isPortOpen(5432))) {
  console.warn('[postgres] nothing listening on :5432. Start the PostgreSQL service (see README).');
}

const meiliData = join(TOOLS_DIR, 'meili-data');
mkdirSync(meiliData, { recursive: true });

await start(
  'mailpit',
  MAILPIT.binary,
  ['--listen', '127.0.0.1:8025', '--smtp', '127.0.0.1:1025'],
  8025,
);
await start(
  'meilisearch',
  MEILISEARCH.binary,
  [
    '--db-path',
    meiliData,
    '--http-addr',
    '127.0.0.1:7700',
    '--master-key',
    process.env.MEILI_MASTER_KEY ?? 'dev-master-key-change-me-0123456789',
    '--no-analytics',
    '--env',
    'development',
  ],
  7700,
);

console.log('Services: Mailpit UI http://localhost:8025 · Meilisearch http://localhost:7700');

const shutdown = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Keep the process alive while children run (or idle if everything was already running).
setInterval(() => {}, 1 << 30);
