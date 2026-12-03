/**
 * Demo data for manual testing: users, categories, listings and their pictures.
 *
 * - Users are created through Better Auth, so passwords are hashed exactly as in real sign-ups.
 * - Listings use fixed ids and are only created when missing: re-running keeps stock and
 *   sales made while testing. Run `pnpm db:reset` for a clean slate.
 * - Pictures are generated SVG placeholders written to storage/seed (no real brands).
 *
 * Usage: pnpm --filter @mr/api seed:demo   (also run by `pnpm bootstrap`)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from '@mr/db';
import { loadDotEnv, parseEnv } from '../src/config/env.js';
import { createAuth } from '../src/modules/identity/infrastructure/auth.js';
import type { Mailer } from '../src/shared/mail/mailer.js';

export const DEMO_PASSWORD = 'Password123!';

const silentMailer: Mailer = { send: async () => {} };

interface DemoUser {
  email: string;
  name: string;
  nickname: string;
  role: string;
}

const USERS: DemoUser[] = [
  { email: 'buyer@demo.local', name: 'Bruno Buyer', nickname: 'BRUNO_BUYER', role: 'buyer' },
  {
    email: 'seller1@demo.local',
    name: 'Tech Corner',
    nickname: 'TECH_CORNER',
    role: 'buyer,seller',
  },
  { email: 'seller2@demo.local', name: 'Casa Viva', nickname: 'CASA_VIVA', role: 'buyer,seller' },
  { email: 'seller3@demo.local', name: 'Sport Lab', nickname: 'SPORT_LAB', role: 'buyer,seller' },
  { email: 'admin@demo.local', name: 'Ada Admin', nickname: 'ADA_ADMIN', role: 'admin' },
];

const CATEGORIES: { id: string; name: string; children: [string, string][] }[] = [
  {
    id: 'electronics',
    name: 'Electronics',
    children: [
      ['electronics-phones', 'Phones'],
      ['electronics-laptops', 'Laptops'],
      ['electronics-audio', 'Audio'],
    ],
  },
  {
    id: 'home',
    name: 'Home',
    children: [
      ['home-kitchen', 'Kitchen'],
      ['home-furniture', 'Furniture'],
    ],
  },
  {
    id: 'sports',
    name: 'Sports',
    children: [
      ['sports-fitness', 'Fitness'],
      ['sports-cycling', 'Cycling'],
    ],
  },
  { id: 'fashion', name: 'Fashion', children: [['fashion-shoes', 'Shoes']] },
];

/** [category, seller (1-3), title, price in ARS, stock, condition] */
type ListingSeed = [string, 1 | 2 | 3, string, string, number, 'new' | 'used'];

const LISTINGS: ListingSeed[] = [
  ['electronics-phones', 1, 'Smartphone Nova X 128 GB, 6.5" display', '389999.00', 12, 'new'],
  ['electronics-phones', 1, 'Smartphone Nova Lite 64 GB, dual SIM', '229999.00', 25, 'new'],
  ['electronics-phones', 1, 'Smartphone Orion Pro 256 GB, triple camera', '749999.00', 5, 'new'],
  ['electronics-phones', 1, 'Smartphone Nova X 128 GB, refurbished', '279999.00', 3, 'used'],
  ['electronics-phones', 1, 'Fast charger 33 W with USB-C cable', '18999.00', 80, 'new'],
  ['electronics-phones', 1, 'Shockproof phone case, transparent', '6499.00', 150, 'new'],
  ['electronics-laptops', 1, 'Laptop Atlas 14" 16 GB RAM 512 GB SSD', '1149999.00', 6, 'new'],
  ['electronics-laptops', 1, 'Laptop Atlas 15" 8 GB RAM 256 GB SSD', '849999.00', 9, 'new'],
  ['electronics-laptops', 1, 'Ultrabook Zephyr 13" aluminium, 1 kg', '1499999.00', 2, 'new'],
  ['electronics-laptops', 1, 'Laptop stand, adjustable aluminium', '24999.00', 40, 'new'],
  ['electronics-audio', 1, 'Wireless earbuds with noise cancelling', '89999.00', 30, 'new'],
  ['electronics-audio', 1, 'Over-ear headphones, 40 h battery', '119999.00', 14, 'new'],
  ['electronics-audio', 1, 'Portable speaker, waterproof IPX7', '64999.00', 22, 'new'],
  ['electronics-audio', 1, 'Turntable with built-in preamp', '259999.00', 1, 'used'],
  ['home-kitchen', 2, 'Non-stick frying pan set, 3 pieces', '45999.00', 35, 'new'],
  ['home-kitchen', 2, 'Electric kettle 1.7 L, stainless steel', '32999.00', 28, 'new'],
  ['home-kitchen', 2, 'Espresso machine 15 bar with milk frother', '289999.00', 7, 'new'],
  ['home-kitchen', 2, 'Chef knife 20 cm, forged steel', '27999.00', 18, 'new'],
  ['home-kitchen', 2, 'Glass food containers, set of 5', '21999.00', 60, 'new'],
  ['home-kitchen', 2, 'Stand mixer 5 L, 10 speeds', '199999.00', 4, 'new'],
  ['home-furniture', 2, 'Ergonomic office chair with lumbar support', '239999.00', 10, 'new'],
  ['home-furniture', 2, 'Solid pine bookshelf, 5 shelves', '129999.00', 8, 'new'],
  ['home-furniture', 2, 'Coffee table, oak finish', '99999.00', 5, 'new'],
  ['home-furniture', 2, 'Standing desk, electric, 140 x 70 cm', '459999.00', 3, 'new'],
  ['home-furniture', 2, 'Vintage armchair, restored', '149999.00', 1, 'used'],
  ['sports-fitness', 3, 'Adjustable dumbbells 2 x 20 kg', '159999.00', 9, 'new'],
  ['sports-fitness', 3, 'Yoga mat 6 mm, non-slip', '19999.00', 70, 'new'],
  ['sports-fitness', 3, 'Resistance bands, set of 5 levels', '12999.00', 90, 'new'],
  ['sports-fitness', 3, 'Folding treadmill, 12 km/h', '699999.00', 2, 'new'],
  ['sports-fitness', 3, 'Kettlebell 12 kg, cast iron', '34999.00', 16, 'new'],
  ['sports-cycling', 3, 'Mountain bike 29", 21 speeds', '549999.00', 4, 'new'],
  ['sports-cycling', 3, 'Urban bike 28", 7 speeds, with basket', '399999.00', 6, 'new'],
  ['sports-cycling', 3, 'Cycling helmet with rear light', '42999.00', 25, 'new'],
  ['sports-cycling', 3, 'Floor pump with pressure gauge', '15999.00', 30, 'new'],
  ['sports-cycling', 3, 'Road bike 54 cm, carbon fork', '899999.00', 1, 'used'],
  ['fashion-shoes', 3, 'Running shoes, breathable mesh', '79999.00', 40, 'new'],
  ['fashion-shoes', 3, 'Trail running shoes, waterproof', '109999.00', 15, 'new'],
  ['fashion-shoes', 3, 'Canvas sneakers, classic white', '39999.00', 55, 'new'],
  ['fashion-shoes', 3, 'Leather boots, lace-up', '139999.00', 8, 'new'],
  ['fashion-shoes', 3, 'Hiking boots, size 42, lightly used', '59999.00', 1, 'used'],
];

const PALETTE = ['#0f766e', '#b45309', '#1d4ed8', '#7c3aed', '#be123c', '#047857', '#4338ca'];

/** Deterministic UUID (version 7 layout) per seed listing, so re-runs find the same rows. */
function listingId(index: number): string {
  return `00000000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`;
}

function pictureSvg(title: string, category: string, variant: number, color: string): string {
  const words = title
    .split(/[\s,]+/)
    .slice(0, 3)
    .join(' ');
  const escape = (value: string) =>
    value.replace(
      /[&<>"]/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!,
    );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="${variant === 0 ? '#f5f5f4' : '#e7e5e4'}"/>
  <circle cx="400" cy="340" r="${variant === 0 ? 190 : 150}" fill="${color}" opacity="0.9"/>
  <text x="400" y="355" text-anchor="middle" font-family="system-ui, sans-serif" font-size="44" font-weight="700" fill="#ffffff">${escape(words)}</text>
  <text x="400" y="640" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" fill="#57534e">${escape(category)} · demo picture ${variant + 1}</text>
</svg>`;
}

async function main(): Promise<void> {
  loadDotEnv();
  const env = parseEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);
  const auth = createAuth(prisma, silentMailer, env);
  const storageDir = fileURLToPath(new URL('../../../storage/seed/', import.meta.url));
  mkdirSync(storageDir, { recursive: true });

  try {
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
        data: { emailVerified: true, status: 'active', role: user.role, nickname: user.nickname },
      });
      userIds.set(user.email, row.id);
    }

    for (const [position, root] of CATEGORIES.entries()) {
      await prisma.category.upsert({
        where: { id: root.id },
        create: { id: root.id, name: root.name, position },
        update: { name: root.name, position },
      });
      for (const [childPosition, [id, name]] of root.children.entries()) {
        await prisma.category.upsert({
          where: { id },
          create: { id, name, parentId: root.id, position: childPosition },
          update: { name, parentId: root.id, position: childPosition },
        });
      }
    }

    const categoryNames = new Map(
      CATEGORIES.flatMap((root) => root.children.map(([id, name]) => [id, name] as const)),
    );
    let created = 0;
    for (const [
      index,
      [categoryId, seller, title, price, stock, condition],
    ] of LISTINGS.entries()) {
      const id = listingId(index);
      const color = PALETTE[index % PALETTE.length]!;
      const pictures = [0, 1].map((variant) => {
        const file = `${id}-${variant + 1}.svg`;
        writeFileSync(
          `${storageDir}${file}`,
          pictureSvg(title, categoryNames.get(categoryId) ?? '', variant, color),
        );
        return { url: `/api/files/seed/${file}`, position: variant };
      });
      const exists = await prisma.listing.findUnique({ where: { id }, select: { id: true } });
      if (exists) continue;
      const [whole = '0', fraction = ''] = price.split('.');
      await prisma.listing.create({
        data: {
          id,
          sellerId: userIds.get(`seller${seller}@demo.local`)!,
          categoryId,
          title,
          description: `${title}.\n\nDemo listing for MercadoRestringido. Nothing here is a real product, and every purchase is simulated.`,
          priceMinor: BigInt(whole + fraction.padEnd(2, '0')),
          currency: env.SITE_CURRENCY,
          availableQuantity: stock,
          condition,
          pictures: { create: pictures },
        },
      });
      created++;
    }

    // eslint-disable-next-line no-console -- CLI output
    console.log(
      `Demo seed complete: ${USERS.length} users (password "${DEMO_PASSWORD}"), ` +
        `${CATEGORIES.length} root categories, ${created} new listings (${LISTINGS.length} total).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

await main();
