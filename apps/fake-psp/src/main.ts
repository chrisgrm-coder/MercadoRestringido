import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildServer } from './server.js';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.FAKE_PSP_PORT ?? 4100);
const apiPort = Number(process.env.API_PORT ?? 4000);
const pendingSeconds = Number(process.env.FAKE_PSP_PENDING_SECONDS ?? 15);
const server = buildServer({
  webhook: {
    url:
      process.env.FAKE_PSP_WEBHOOK_URL ??
      `http://127.0.0.1:${apiPort}/api/v1/payments/webhooks/fake-psp`,
    secret: process.env.FAKE_PSP_WEBHOOK_SECRET ?? 'dev-webhook-secret-change-me',
  },
  // 0 or less: CONT payments stay pending until resolved by hand on the PSP's page.
  pendingResolveMs: pendingSeconds > 0 ? pendingSeconds * 1000 : null,
  // Local data, ignored by git: payments survive a restart, so they can still be refunded.
  stateFile:
    process.env.FAKE_PSP_STATE_FILE ??
    fileURLToPath(new URL('../../../.tools/fake-psp.json', import.meta.url)),
});

await server.listen({ port, host: '127.0.0.1' });
