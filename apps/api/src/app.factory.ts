import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { mkdirSync } from 'node:fs';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { ENV, type Env, storageDir } from './config/env.js';
import { MAX_PICTURE_BYTES } from './modules/catalog/index.js';
import { ProblemDetailsFilter } from './shared/http/problem-details.filter.js';

export interface CreateAppOptions {
  /** Keep Nest's startup logs quiet (tests). */
  silent?: boolean;
}

/**
 * Builds the fully configured application. Shared by `main.ts` and the integration
 * tests, so tests exercise exactly what runs in development.
 */
export async function createApp(options: CreateAppOptions = {}): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    trustProxy: true,
    // One id per request: reuse the caller's X-Request-Id or create one. It is written
    // back on the raw headers so the pino logger and Problem Details share it.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && incoming.length <= 128 ? incoming : randomUUID();
      req.headers['x-request-id'] = id;
      return id;
    },
  });

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    bufferLogs: true,
    logger: options.silent ? false : undefined,
  });
  if (!options.silent) app.useLogger(app.get(Logger));

  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onSend', async (request, reply) => {
    void reply.header('x-request-id', request.id);
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  // Uploaded and seeded files (local disk instead of an object store). The web app proxies
  // /api/* here, so the browser loads them same-origin.
  const storage = storageDir(app.get<Env>(ENV));
  mkdirSync(storage, { recursive: true });
  await app.register(fastifyStatic, {
    root: storage,
    prefix: '/api/files/',
    maxAge: '1h',
    dotfiles: 'deny',
  });
  // Picture uploads: one file per request, size-checked while streaming.
  await app.register(multipart, {
    limits: { files: 1, fileSize: MAX_PICTURE_BYTES, fields: 5, parts: 6 },
  });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  const openApi = new DocumentBuilder()
    .setTitle('MercadoRestringido API')
    .setDescription('Simulated marketplace API. Errors follow RFC 9457 (application/problem+json).')
    .setVersion('1')
    .addCookieAuth('better-auth.session_token')
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, openApi), {
    jsonDocumentUrl: 'docs/openapi.json',
  });

  return app;
}
