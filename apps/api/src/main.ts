import 'reflect-metadata';
import { loadDotEnv, parseEnv } from './config/env.js';

loadDotEnv();
const env = parseEnv();

const { createApp } = await import('./app.factory.js');
const app = await createApp();
await app.listen({ port: env.API_PORT, host: '127.0.0.1' });

console.log(
  `API ready on http://localhost:${env.API_PORT} (OpenAPI: http://localhost:${env.API_PORT}/docs)`,
);
