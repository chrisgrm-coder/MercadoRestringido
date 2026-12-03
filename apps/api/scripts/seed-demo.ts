/**
 * Demo data for manual testing: users, categories, listings and their pictures.
 *
 * - Users are created through Better Auth, so passwords are hashed exactly as in real sign-ups.
 * - Listings use fixed ids. Re-running updates their title, description, price and category
 *   but keeps stock and sales made while testing. Run `pnpm db:reset` for a clean slate.
 * - Shopper-facing content (names, categories, listings) is Spanish (es-CO) priced in COP.
 * - Pictures are generated SVG placeholders written to storage/seed (no real brands).
 *
 * Usage: pnpm --filter @mr/api seed:demo   (also run by `pnpm bootstrap`)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from '@mr/db';
import { Money } from '@mr/money';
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
  { email: 'buyer@demo.local', name: 'Bruno Pérez', nickname: 'BRUNO_COMPRAS', role: 'buyer' },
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

/** Category ids are technical (English slugs); names are what shoppers see (es-CO). */
const CATEGORIES: { id: string; name: string; children: [string, string][] }[] = [
  {
    id: 'electronics',
    name: 'Tecnología',
    children: [
      ['electronics-phones', 'Celulares y accesorios'],
      ['electronics-laptops', 'Computadores'],
      ['electronics-audio', 'Audio'],
    ],
  },
  {
    id: 'home',
    name: 'Hogar y Muebles',
    children: [
      ['home-kitchen', 'Cocina'],
      ['home-furniture', 'Muebles'],
    ],
  },
  {
    id: 'sports',
    name: 'Deportes y Fitness',
    children: [
      ['sports-fitness', 'Fitness'],
      ['sports-cycling', 'Ciclismo'],
    ],
  },
  { id: 'fashion', name: 'Ropa y Calzado', children: [['fashion-shoes', 'Calzado']] },
];

/** [category, seller (1-3), title, price in major units of the site currency (COP), stock, condition] */
type ListingSeed = [string, 1 | 2 | 3, string, string, number, 'new' | 'used'];

const LISTINGS: ListingSeed[] = [
  ['electronics-phones', 1, 'Celular Nova X 128 GB, pantalla de 6,5"', '1299900', 12, 'new'],
  ['electronics-phones', 1, 'Celular Nova Lite 64 GB, dual SIM', '749900', 25, 'new'],
  ['electronics-phones', 1, 'Celular Orion Pro 256 GB, triple cámara', '2499900', 5, 'new'],
  ['electronics-phones', 1, 'Celular Nova X 128 GB, reacondicionado', '899900', 3, 'used'],
  ['electronics-phones', 1, 'Cargador rápido 33 W con cable USB-C', '59900', 80, 'new'],
  ['electronics-phones', 1, 'Funda antigolpes para celular, transparente', '24900', 150, 'new'],
  ['electronics-laptops', 1, 'Portátil Atlas 14" 16 GB RAM 512 GB SSD', '3799900', 6, 'new'],
  ['electronics-laptops', 1, 'Portátil Atlas 15" 8 GB RAM 256 GB SSD', '2799900', 9, 'new'],
  ['electronics-laptops', 1, 'Ultrabook Zephyr 13" en aluminio, 1 kg', '4999900', 2, 'new'],
  ['electronics-laptops', 1, 'Soporte para portátil en aluminio, ajustable', '89900', 40, 'new'],
  ['electronics-audio', 1, 'Audífonos inalámbricos con cancelación de ruido', '299900', 30, 'new'],
  ['electronics-audio', 1, 'Audífonos de diadema, 40 h de batería', '399900', 14, 'new'],
  ['electronics-audio', 1, 'Parlante portátil resistente al agua IPX7', '219900', 22, 'new'],
  ['electronics-audio', 1, 'Tornamesa con preamplificador integrado', '849900', 1, 'used'],
  ['home-kitchen', 2, 'Juego de sartenes antiadherentes, 3 piezas', '149900', 35, 'new'],
  ['home-kitchen', 2, 'Hervidor eléctrico 1,7 L en acero inoxidable', '109900', 28, 'new'],
  ['home-kitchen', 2, 'Cafetera espresso 15 bar con espumador', '949900', 7, 'new'],
  ['home-kitchen', 2, 'Cuchillo de chef 20 cm en acero forjado', '89900', 18, 'new'],
  ['home-kitchen', 2, 'Recipientes de vidrio para alimentos, set de 5', '69900', 60, 'new'],
  ['home-kitchen', 2, 'Batidora de pedestal 5 L, 10 velocidades', '649900', 4, 'new'],
  ['home-furniture', 2, 'Silla ergonómica de oficina con soporte lumbar', '789900', 10, 'new'],
  ['home-furniture', 2, 'Biblioteca en pino macizo, 5 entrepaños', '429900', 8, 'new'],
  ['home-furniture', 2, 'Mesa de centro con acabado en roble', '329900', 5, 'new'],
  ['home-furniture', 2, 'Escritorio eléctrico de pie, 140 x 70 cm', '1499900', 3, 'new'],
  ['home-furniture', 2, 'Poltrona vintage restaurada', '489900', 1, 'used'],
  ['sports-fitness', 3, 'Mancuernas ajustables 2 x 20 kg', '529900', 9, 'new'],
  ['sports-fitness', 3, 'Tapete de yoga 6 mm antideslizante', '64900', 70, 'new'],
  ['sports-fitness', 3, 'Bandas de resistencia, set de 5 niveles', '42900', 90, 'new'],
  ['sports-fitness', 3, 'Caminadora plegable, 12 km/h', '2299900', 2, 'new'],
  ['sports-fitness', 3, 'Pesa rusa (kettlebell) 12 kg en hierro fundido', '114900', 16, 'new'],
  ['sports-cycling', 3, 'Bicicleta todoterreno rin 29, 21 cambios', '1799900', 4, 'new'],
  ['sports-cycling', 3, 'Bicicleta urbana rin 28, 7 cambios, con canasta', '1299900', 6, 'new'],
  ['sports-cycling', 3, 'Casco de ciclismo con luz trasera', '139900', 25, 'new'],
  ['sports-cycling', 3, 'Bomba de piso con manómetro', '52900', 30, 'new'],
  ['sports-cycling', 3, 'Bicicleta de ruta talla 54, horquilla de carbono', '2949900', 1, 'used'],
  ['fashion-shoes', 3, 'Tenis para correr en malla transpirable', '259900', 40, 'new'],
  ['fashion-shoes', 3, 'Tenis de trail running impermeables', '359900', 15, 'new'],
  ['fashion-shoes', 3, 'Tenis de lona blancos clásicos', '129900', 55, 'new'],
  ['fashion-shoes', 3, 'Botas de cuero con cordones', '459900', 8, 'new'],
  ['fashion-shoes', 3, 'Botas de senderismo talla 42, poco uso', '194900', 1, 'used'],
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
  <text x="400" y="640" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" fill="#57534e">${escape(category)} · foto de demostración ${variant + 1}</text>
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
    let updated = 0;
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
      const content = {
        categoryId,
        title,
        description: `${title}.\n\nPublicación de demostración de MercadoRestringido. No es un producto real y toda compra es simulada.`,
        priceMinor: Money.fromMajor(price, env.SITE_CURRENCY).amount,
        currency: env.SITE_CURRENCY,
        condition,
      };
      const exists = await prisma.listing.findUnique({ where: { id }, select: { id: true } });
      if (exists) {
        await prisma.listing.update({ where: { id }, data: content });
        updated++;
        continue;
      }
      await prisma.listing.create({
        data: {
          id,
          sellerId: userIds.get(`seller${seller}@demo.local`)!,
          ...content,
          availableQuantity: stock,
          pictures: { create: pictures },
        },
      });
      created++;
    }

    // eslint-disable-next-line no-console -- CLI output
    console.log(
      `Demo seed complete: ${USERS.length} users (password "${DEMO_PASSWORD}"), ` +
        `${CATEGORIES.length} root categories, ${created} new and ${updated} updated listings ` +
        `(${LISTINGS.length} total, ${env.SITE_CURRENCY}).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

await main();
