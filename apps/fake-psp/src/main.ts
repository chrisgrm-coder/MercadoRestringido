import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildServer } from './server.js';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.FAKE_PSP_PORT ?? 4100);
const server = buildServer();

await server.listen({ port, host: '127.0.0.1' });
