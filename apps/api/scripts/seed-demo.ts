/**
 * Demo data for manual testing: users, categories with attributes, ~300 listings (some
 * with variations) and their pictures. Definitions live in scripts/seed/.
 *
 * - Users are created through Better Auth, so passwords are hashed exactly as in real sign-ups.
 * - Listings use deterministic ids. Re-running updates their content (title, price, category,
 *   attributes) but keeps stock and sales made while testing. `pnpm db:reset` starts clean.
 * - Shopper-facing content is Spanish (es-CO) priced in COP. Brands are made up.
 * - Pictures are generated SVG placeholders written to storage/seed.
 * - Sellers and the demo buyer find a few notifications (questions) in the bell.
 *
 * Usage: pnpm --filter @mr/api seed:demo   (also run by `pnpm bootstrap`)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createPrismaClient, type PrismaClient } from '@mr/db';
import { type CurrencyCode, Money } from '@mr/money';
import { loadDotEnv, parseEnv, storageDir as storageRoot } from '../src/config/env.js';
import { combinationKey } from '../src/modules/catalog/domain/variation.js';
import { createAuth } from '../src/modules/identity/infrastructure/auth.js';
import type { Mailer } from '../src/shared/mail/mailer.js';
import { ATTRIBUTES, CATALOG, USERS } from './seed/data.js';
import { generateListings, type SeedListing } from './seed/generate.js';

export const DEMO_PASSWORD = 'Password123!';

const silentMailer: Mailer = { send: async () => {} };
const DAY_MS = 24 * 60 * 60 * 1000;

function escapeXml(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
  );
}

function pictureSvg(title: string, caption: string, variant: number, color: string): string {
  const words = title
    .split(/[\s,]+/)
    .slice(0, 3)
    .join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="${variant === 0 ? '#f5f5f4' : '#e7e5e4'}"/>
  <circle cx="400" cy="340" r="${variant === 0 ? 190 : 150}" fill="${color}" opacity="0.9"/>
  <text x="400" y="355" text-anchor="middle" font-family="system-ui, sans-serif" font-size="44" font-weight="700" fill="#ffffff" stroke="#00000033" stroke-width="1">${escapeXml(words)}</text>
  <text x="400" y="640" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" fill="#57534e">${escapeXml(caption)}</text>
</svg>`;
}

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
}

/**
 * Premium for every listing with variations and one in three of the rest, so search shows a
 * mix and the product page shows installments on Premium listings.
 */
function demoListingType(listing: SeedListing): 'classic' | 'premium' {
  return listing.variations.length > 0 || Number(listing.id.slice(-12)) % 3 === 0
    ? 'premium'
    : 'classic';
}

/** Simulated per-category fees (basis points) on top of the defaults the migration adds. */
const DEMO_FEE_OVERRIDES: { categoryId: string; classic: number; premium: number }[] = [
  { categoryId: 'electronics', classic: 1100, premium: 1550 },
  { categoryId: 'fashion', classic: 1400, premium: 1850 },
  { categoryId: 'beauty', classic: 1300, premium: 1750 },
];

async function seedFeeRules(prisma: PrismaClient, currency: string): Promise<void> {
  const defaults = await prisma.feeRule.findMany({ where: { currency, categoryId: null } });
  for (const override of DEMO_FEE_OVERRIDES) {
    for (const listingType of ['classic', 'premium'] as const) {
      const base = defaults.find((rule) => rule.listingType === listingType);
      if (!base) throw new Error(`Missing default ${listingType} fee rule for ${currency}`);
      await prisma.feeRule.deleteMany({
        where: { currency, listingType, categoryId: override.categoryId },
      });
      await prisma.feeRule.create({
        data: {
          currency,
          listingType,
          categoryId: override.categoryId,
          rateBp: override[listingType],
          fixedFeeMinor: base.fixedFeeMinor,
          fixedFeeBelowMinor: base.fixedFeeBelowMinor,
        },
      });
    }
  }
}

const DEMO_SELLER_SINCE = new Date('2025-03-01T15:00:00Z');

async function seedUsers(prisma: PrismaClient, auth: ReturnType<typeof createAuth>) {
  const userIds = new Map<string, string>();
  for (const user of USERS) {
    let row = await prisma.user.findUnique({ where: { email: user.email } });
    if (!row) {
      await auth.api.signUpEmail({
        body: { name: user.name, email: user.email, password: DEMO_PASSWORD },
      });
      row = await prisma.user.findUniqueOrThrow({ where: { email: user.email } });
    }
    await prisma.user.update({
      where: { id: row.id },
      data: {
        emailVerified: true,
        status: 'active',
        role: user.role,
        nickname: user.nickname,
        // Demo sellers have been selling for a while (shown as "Vendes desde").
        sellerSince: user.role.split(',').includes('seller') ? DEMO_SELLER_SINCE : null,
      },
    });
    userIds.set(user.email, row.id);
  }
  return userIds;
}

async function seedCatalogStructure(prisma: PrismaClient) {
  for (const attribute of ATTRIBUTES) {
    const data = {
      name: attribute.name,
      type: attribute.type ?? 'text',
      unit: attribute.unit ?? null,
    };
    await prisma.attribute.upsert({
      where: { id: attribute.id },
      create: { id: attribute.id, ...data },
      update: data,
    });
  }

  for (const [position, root] of CATALOG.entries()) {
    await prisma.category.upsert({
      where: { id: root.id },
      create: { id: root.id, name: root.name, position },
      update: { name: root.name, parentId: null, position },
    });
    for (const [leafPosition, leaf] of root.leaves.entries()) {
      await prisma.category.upsert({
        where: { id: leaf.id },
        create: { id: leaf.id, name: leaf.name, parentId: root.id, position: leafPosition },
        update: { name: leaf.name, parentId: root.id, position: leafPosition },
      });
      const links = [
        { attributeId: 'brand', required: true, filterable: true, isVariation: false },
        { attributeId: 'model', required: false, filterable: false, isVariation: false },
        ...Object.keys(leaf.attrs ?? {}).map((attributeId) => ({
          attributeId,
          required: false,
          filterable: true,
          isVariation: false,
        })),
        ...Object.keys(leaf.variation ?? {}).map((attributeId) => ({
          attributeId,
          required: false,
          filterable: true,
          isVariation: true,
        })),
      ];
      await prisma.categoryAttribute.deleteMany({
        where: { categoryId: leaf.id, attributeId: { notIn: links.map((l) => l.attributeId) } },
      });
      for (const [linkPosition, link] of links.entries()) {
        const data = { ...link, position: linkPosition };
        await prisma.categoryAttribute.upsert({
          where: {
            categoryId_attributeId: { categoryId: leaf.id, attributeId: link.attributeId },
          },
          create: { categoryId: leaf.id, ...data },
          update: data,
        });
      }
    }
  }
}

async function seedListing(
  prisma: PrismaClient,
  listing: SeedListing,
  sellerId: string,
  currency: CurrencyCode,
  storageDir: string,
  categoryNames: Map<string, string>,
): Promise<'created' | 'updated'> {
  const caption = categoryNames.get(listing.categoryId) ?? '';
  const pictures = [0, 1].map((variant) => {
    const file = `${listing.id}-${variant + 1}.svg`;
    writeFileSync(
      `${storageDir}${file}`,
      pictureSvg(
        listing.title,
        `${caption} · foto de demostración ${variant + 1}`,
        variant,
        listing.hex,
      ),
    );
    return { url: `/api/files/seed/${file}`, position: variant };
  });

  const content = {
    categoryId: listing.categoryId,
    title: listing.title,
    description: listing.description,
    priceMinor: Money.fromMajor(String(listing.price), currency).amount,
    originalPriceMinor: listing.originalPrice
      ? Money.fromMajor(String(listing.originalPrice), currency).amount
      : null,
    currency,
    condition: listing.condition,
    listingType: demoListingType(listing),
  };

  const exists = await prisma.listing.findUnique({
    where: { id: listing.id },
    select: { id: true },
  });
  if (exists) {
    await prisma.listing.update({ where: { id: listing.id }, data: content });
  } else {
    await prisma.listing.create({
      data: {
        id: listing.id,
        sellerId,
        ...content,
        availableQuantity: listing.stock,
        soldQuantity: listing.sold,
        createdAt: new Date(Date.now() - listing.daysAgo * DAY_MS),
        pictures: { create: pictures },
      },
    });
  }

  // Attributes are fully defined by the seed: replace them.
  await prisma.listingAttribute.deleteMany({ where: { listingId: listing.id } });
  await prisma.listingAttribute.createMany({
    data: listing.attributes.map((a) => ({ listingId: listing.id, ...a })),
  });

  // Variations: create missing ones with their stock; never reset stock of existing ones.
  let createdVariations = 0;
  for (const variation of listing.variations) {
    const key = combinationKey(variation.combination);
    let pictureUrl: string | null = null;
    if (variation.hex) {
      const color = variation.combination.find((p) => p.attributeId === 'color')!.value;
      const file = `${listing.id}-c-${slug(color)}.svg`;
      writeFileSync(
        `${storageDir}${file}`,
        pictureSvg(listing.title, `${caption} · ${color}`, 0, variation.hex),
      );
      pictureUrl = `/api/files/seed/${file}`;
    }
    const combination = variation.combination.map((part) => ({ ...part }));
    const existing = await prisma.listingVariation.findUnique({
      where: { listingId_combinationKey: { listingId: listing.id, combinationKey: key } },
      select: { id: true },
    });
    if (existing) {
      await prisma.listingVariation.update({
        where: { id: existing.id },
        data: { combination, pictureUrl },
      });
    } else {
      await prisma.listingVariation.create({
        data: {
          listingId: listing.id,
          combination,
          combinationKey: key,
          availableQuantity: variation.stock,
          pictureUrl,
        },
      });
      createdVariations++;
    }
  }
  if (createdVariations > 0) {
    // With variations, the listing's stock is the sum of theirs.
    const { _sum } = await prisma.listingVariation.aggregate({
      where: { listingId: listing.id },
      _sum: { availableQuantity: true },
    });
    await prisma.listing.update({
      where: { id: listing.id },
      data: { availableQuantity: _sum.availableQuantity ?? 0 },
    });
  }
  return exists ? 'updated' : 'created';
}

async function main(): Promise<void> {
  loadDotEnv();
  const env = parseEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);
  const auth = createAuth(prisma, silentMailer, env);
  const storageDir = `${storageRoot(env)}seed/`;
  mkdirSync(storageDir, { recursive: true });

  try {
    const userIds = await seedUsers(prisma, auth);

    // The demo buyer can check out without typing an address.
    const buyerId = userIds.get('buyer@demo.local')!;
    if ((await prisma.address.count({ where: { userId: buyerId } })) === 0) {
      await prisma.address.create({
        data: {
          userId: buyerId,
          contactName: 'Bruno Pérez',
          contactPhone: '+57 300 555 0101',
          streetName: 'Carrera 7',
          streetNumber: '# 72-41',
          apartment: 'Apto 502',
          city: 'Bogotá',
          state: 'Cundinamarca',
          country: env.SITE_COUNTRY,
          references: 'Barrio Quinta Camacho',
          isDefaultShipping: true,
        },
      });
    }

    // Sellers ship from three cities, so the cart shows different zones.
    for (const [email, contactName, streetName, streetNumber, city, state] of [
      ['seller1@demo.local', 'Bodega Tech Corner', 'Calle 13', '# 37-35', 'Bogotá', 'Bogotá D.C.'],
      ['seller2@demo.local', 'Bodega Casa Viva', 'Carrera 48', '# 20-114', 'Medellín', 'Antioquia'],
      [
        'seller3@demo.local',
        'Bodega Sport Lab',
        'Avenida 6N',
        '# 23-61',
        'Cali',
        'Valle del Cauca',
      ],
    ] as const) {
      const userId = userIds.get(email)!;
      if ((await prisma.address.count({ where: { userId } })) > 0) continue;
      await prisma.address.create({
        data: {
          userId,
          contactName,
          contactPhone: '+57 300 555 0202',
          streetName,
          streetNumber,
          city,
          state,
          country: env.SITE_COUNTRY,
          isDefaultShipping: true,
        },
      });
    }

    // One seller can withdraw right away; the others show how to add an account.
    await prisma.bankAccount.upsert({
      where: { userId: userIds.get('seller1@demo.local')! },
      create: {
        userId: userIds.get('seller1@demo.local')!,
        bank: 'Banco Cordillera',
        type: 'savings',
        number: '24011223344',
        holderName: 'Bodega Tech Corner',
        documentNumber: '900555010',
        updatedAt: new Date(),
      },
      update: {},
    });

    await seedCatalogStructure(prisma);
    await seedFeeRules(prisma, env.SITE_CURRENCY);

    const categoryNames = new Map(
      CATALOG.flatMap((root) => root.leaves.map((leaf) => [leaf.id, leaf.name] as const)),
    );
    const listings = generateListings();
    const counts = { created: 0, updated: 0 };
    for (const listing of listings) {
      const sellerId = userIds.get(`seller${listing.seller}@demo.local`)!;
      const result = await seedListing(
        prisma,
        listing,
        sellerId,
        env.SITE_CURRENCY,
        storageDir,
        categoryNames,
      );
      counts[result]++;
    }
    const questionCount = await seedQuestions(prisma, listings, userIds);
    const cartItems = await seedCart(prisma, listings, userIds);
    const notificationCount = await seedNotifications(prisma);

    const leafCount = CATALOG.reduce((sum, root) => sum + root.leaves.length, 0);
    const withVariations = listings.filter((l) => l.variations.length > 0).length;
    // eslint-disable-next-line no-console -- CLI output
    console.log(
      `Demo seed complete: ${USERS.length} users (password "${DEMO_PASSWORD}"), ` +
        `${CATALOG.length} root and ${leafCount} leaf categories, ${listings.length} listings ` +
        `(${counts.created} new, ${counts.updated} updated, ${withVariations} with variations, ` +
        `${questionCount} questions, ${cartItems} new items in the demo buyer's cart, ` +
        `${notificationCount} new notifications, ` +
        `${env.SITE_CURRENCY}).`,
    );
    await reindexSearch(env.API_PORT);
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * The demo buyer starts with two items from two sellers in the cart, so "Carrito" can be tried
 * without adding anything. Only when they have no cart yet: re-runs keep what they changed.
 */
async function seedCart(
  prisma: PrismaClient,
  listings: SeedListing[],
  userIds: Map<string, string>,
): Promise<number> {
  const buyerId = userIds.get('buyer@demo.local')!;
  if (await prisma.cart.findUnique({ where: { ownerId: buyerId } })) return 0;
  const picks = [1, 2].flatMap((seller) => {
    const listing = listings.find((l) => l.seller === seller && l.variations.length === 0);
    return listing ? [listing.id] : [];
  });
  const rows = await prisma.listing.findMany({ where: { id: { in: picks } } });
  const now = new Date();
  await prisma.cart.create({
    data: {
      ownerId: buyerId,
      createdAt: now,
      updatedAt: now,
      items: {
        create: rows.map((row, index) => ({
          listingId: row.id,
          quantity: 1,
          unitPriceMinor: row.priceMinor,
          currency: row.currency,
          addedAt: new Date(now.getTime() - index * 60_000),
        })),
      },
    },
  });
  return rows.length;
}

/** Generic questions any product gets; [question, answer or null if still open]. */
const DEMO_QUESTIONS: [string, string | null][] = [
  ['¿Tiene garantía?', 'Sí, tiene 3 meses de garantía directamente con nosotros.'],
  ['¿Hacen envíos a Medellín?', '¡Hola! Sí, enviamos a todo el país. Llega en 2 a 4 días hábiles.'],
  ['¿Está disponible para entrega inmediata?', null],
];

/**
 * A few questions from the demo buyer on every fifth listing, most of them answered, so the
 * product pages and the sellers' "Preguntas" inbox have content. Deterministic ids: re-runs
 * reset them to these texts.
 */
async function seedQuestions(
  prisma: PrismaClient,
  listings: SeedListing[],
  userIds: Map<string, string>,
): Promise<number> {
  const askerId = userIds.get('buyer@demo.local')!;
  let count = 0;
  for (const [index, listing] of listings.entries()) {
    if (index % 5 !== 0) continue;
    const sellerId = userIds.get(`seller${listing.seller}@demo.local`)!;
    const asked = DEMO_QUESTIONS.slice(0, index % 2 === 0 ? 3 : 2);
    for (const [n, [text, answer]] of asked.entries()) {
      count++;
      const id = `00000000-0000-7000-9000-${String(count).padStart(12, '0')}`;
      const createdAt = new Date(Date.now() - (listing.daysAgo / 2 + 3 - n) * DAY_MS);
      const data = {
        listingId: listing.id,
        listingTitle: listing.title,
        sellerId,
        askerId,
        text,
        answer,
        createdAt,
        answeredAt: answer ? new Date(createdAt.getTime() + DAY_MS / 4) : null,
      };
      await prisma.question.upsert({ where: { id }, create: { id, ...data }, update: data });
    }
  }
  return count;
}

/** How many demo notifications each demo user gets per kind. */
const DEMO_NOTIFICATIONS = 3;

/**
 * The bell starts with something to show: each seller hears of their newest open questions and
 * the demo buyer of their newest answers. The question's id stands in for the event, so
 * re-runs add nothing (one notification per event and user).
 */
async function seedNotifications(prisma: PrismaClient): Promise<number> {
  const seeded = {
    id: {
      gte: '00000000-0000-7000-9000-000000000000',
      lte: '00000000-0000-7000-9000-ffffffffffff',
    },
  };
  const open = await prisma.question.findMany({
    where: { ...seeded, answer: null },
    orderBy: { createdAt: 'desc' },
  });
  const answered = await prisma.question.findMany({
    where: { ...seeded, answeredAt: { not: null } },
    orderBy: { answeredAt: 'desc' },
    take: DEMO_NOTIFICATIONS,
  });
  const perSeller = new Map<string, number>();
  const asked = open.filter((q) => {
    const seen = perSeller.get(q.sellerId) ?? 0;
    perSeller.set(q.sellerId, seen + 1);
    return seen < DEMO_NOTIFICATIONS;
  });
  const { count } = await prisma.notification.createMany({
    data: [
      ...asked.map((q) => ({
        userId: q.sellerId,
        type: 'question_asked',
        params: { listingTitle: q.listingTitle },
        link: '/account/questions',
        eventId: q.id,
        createdAt: q.createdAt,
      })),
      ...answered.map((q) => ({
        userId: q.askerId,
        type: 'question_answered',
        params: { listingTitle: q.listingTitle },
        link: `/listing/${q.listingId}#questions`,
        eventId: q.id,
        createdAt: q.answeredAt!,
      })),
    ],
    skipDuplicates: true,
  });
  return count;
}

/**
 * The seed writes straight to the database, which emits no catalog events. A running API is
 * asked to rebuild its search index; otherwise the API rebuilds it when it starts.
 */
async function reindexSearch(port: number): Promise<void> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/search/reindex`, {
      method: 'POST',
      signal: AbortSignal.timeout(60_000),
    });
    const body = res.ok ? ((await res.json()) as { indexed: number }) : null;
    // eslint-disable-next-line no-console -- CLI output
    console.log(
      body
        ? `Search index rebuilt: ${body.indexed} listings.`
        : `Search index not rebuilt (API answered ${res.status}); restart the API to rebuild it.`,
    );
  } catch {
    // eslint-disable-next-line no-console -- CLI output
    console.log('API not running: the search index is rebuilt when it starts.');
  }
}

await main();
