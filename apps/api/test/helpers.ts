import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { createApp } from '../src/app.factory.js';
import { combinationKey } from '../src/modules/catalog/domain/variation.js';
import { SearchIndexer } from '../src/modules/search/index.js';
import { Mailer } from '../src/shared/mail/mailer.js';
import type { MemoryMailer } from '../src/shared/mail/memory-mailer.js';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';

export interface TestContext {
  app: NestFastifyApplication;
  http: FastifyInstance;
  mailer: MemoryMailer;
  prisma: PrismaService['client'];
}

export async function startTestApp(): Promise<TestContext> {
  const app = await createApp({ silent: true });
  await app.init();
  const http = app.getHttpAdapter().getInstance();
  await http.ready();
  return {
    app,
    http,
    mailer: app.get(Mailer) as MemoryMailer,
    prisma: app.get(PrismaService).client,
  };
}

export async function waitFor<T>(
  probe: () => T | undefined | Promise<T | undefined>,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for condition');
}

const ORIGIN = { origin: 'http://localhost:3000' };

export interface TestUser {
  id: string;
  email: string;
  cookie: string;
}

function cookieHeader(setCookie: string | string[] | undefined): string {
  return (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
    .map((c) => c.split(';')[0])
    .filter(Boolean)
    .join('; ');
}

/** Signs a new user up (Better Auth signs them in right away) and returns their cookie. */
export async function signUp(
  ctx: TestContext,
  options: { verified?: boolean; name?: string } = {},
): Promise<TestUser> {
  const email = `user-${randomUUID().slice(0, 8)}@example.com`;
  const res = await ctx.http.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: ORIGIN,
    payload: { email, password: 'correct-horse-42', name: options.name ?? 'Test User' },
  });
  if (res.statusCode !== 200) throw new Error(`Sign-up failed: ${res.body}`);
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email } });
  if (options.verified) {
    await ctx.prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, status: 'active' },
    });
  }
  return { id: user.id, email, cookie: cookieHeader(res.headers['set-cookie']) };
}

let listingCounter = 0;

export interface TestListingOptions {
  priceMinor?: bigint;
  originalPriceMinor?: bigint;
  stock?: number;
  title?: string;
  condition?: 'new' | 'used';
  /** Defaults to classic (no installments on the product page). */
  listingType?: 'classic' | 'premium';
  /** Defaults to `test-leaf` (child of `test-root`); any other category must exist. */
  categoryId?: string;
  attributes?: Record<string, string>;
  /** Variations, each with its own stock; the listing's stock becomes their sum. */
  variations?: { combination: Record<string, string>; stock: number; pictureUrl?: string }[];
}

/**
 * An active listing owned by `sellerId`, already searchable. Listings created straight in the
 * database emit no catalog event, so this indexes it as the API does on startup.
 */
export async function createListing(
  ctx: TestContext,
  sellerId: string,
  options: TestListingOptions = {},
): Promise<string> {
  await ctx.prisma.category.upsert({
    where: { id: 'test-root' },
    create: { id: 'test-root', name: 'Test root' },
    update: {},
  });
  await ctx.prisma.category.upsert({
    where: { id: 'test-leaf' },
    create: { id: 'test-leaf', name: 'Test leaf', parentId: 'test-root' },
    update: {},
  });
  listingCounter++;
  const listing = await ctx.prisma.listing.create({
    data: {
      sellerId,
      categoryId: options.categoryId ?? 'test-leaf',
      title: options.title ?? `Test gadget ${listingCounter}`,
      description: 'A test listing',
      priceMinor: options.priceMinor ?? 1_000_000n,
      originalPriceMinor: options.originalPriceMinor ?? null,
      currency: 'COP',
      condition: options.condition ?? 'new',
      listingType: options.listingType ?? 'classic',
      availableQuantity: options.variations
        ? options.variations.reduce((sum, v) => sum + v.stock, 0)
        : (options.stock ?? 5),
      pictures: { create: [{ url: '/api/files/test.svg', position: 0 }] },
      attributes: {
        create: Object.entries(options.attributes ?? {}).map(([attributeId, value]) => ({
          attributeId,
          value,
        })),
      },
      variations: {
        create: (options.variations ?? []).map((variation) => {
          const combination = Object.entries(variation.combination).map(([attributeId, value]) => ({
            attributeId,
            value,
          }));
          return {
            combination,
            combinationKey: combinationKey(combination),
            availableQuantity: variation.stock,
            pictureUrl: variation.pictureUrl ?? null,
          };
        }),
      },
    },
  });
  await ctx.app.get(SearchIndexer).refresh([listing.id]);
  return listing.id;
}

/** A Colombian address: no postal code, as most buyers leave it empty. */
export const TEST_ADDRESS = {
  contactName: 'Test Buyer',
  contactPhone: '+57 300 123 4567',
  streetName: 'Calle 93',
  streetNumber: '# 11-26',
  city: 'Bogotá',
  state: 'Cundinamarca',
  references: 'Chicó Norte',
};

/** "Buy now": places a one-listing purchase shipped to TEST_ADDRESS. */
export function buyNow(
  ctx: TestContext,
  user: TestUser,
  listing: { listingId: string; variationId?: string; quantity?: number },
) {
  return ctx.http.inject({
    method: 'POST',
    url: '/api/v1/purchases',
    headers: { cookie: user.cookie },
    payload: {
      from: 'listing',
      listing: { quantity: 1, ...listing },
      newAddress: TEST_ADDRESS,
    },
  });
}

/** Pays a purchase with a test card; the holder name picks the outcome (APRO, OTHE, CONT…). */
export function payPurchase(
  ctx: TestContext,
  user: TestUser,
  purchaseId: string,
  holder: string,
  key: string = randomUUID(),
) {
  return ctx.http.inject({
    method: 'POST',
    url: `/api/v1/purchases/${purchaseId}/payments`,
    headers: { cookie: user.cookie, 'idempotency-key': key },
    payload: card(holder),
  });
}

export const card = (holderName: string) => ({
  cardNumber: '4509 9535 6623 3704',
  holderName,
  expiry: '11/30',
  securityCode: '123',
});

/** A multipart/form-data body with one file in the "file" field. */
export function multipartFile(
  bytes: Buffer,
  filename = 'foto.jpg',
  contentType = 'image/jpeg',
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----mr${randomUUID()}`;
  const head =
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  return {
    payload: Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

/** A plain JPEG of the given size, generated in memory. */
export function testJpeg(width = 800, height = 600): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#3b82f6' } })
    .jpeg()
    .toBuffer();
}

/** Uploads a picture as `user` (a seller) and returns its URL. */
export async function uploadPicture(ctx: TestContext, user: TestUser): Promise<string> {
  const { payload, headers } = multipartFile(await testJpeg());
  const res = await ctx.http.inject({
    method: 'POST',
    url: '/api/v1/pictures',
    headers: { ...headers, cookie: user.cookie },
    payload,
  });
  if (res.statusCode !== 201) throw new Error(`Upload failed: ${res.body}`);
  return res.json().url as string;
}
