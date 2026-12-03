/**
 * Turns the catalog definition into concrete demo listings. Fully deterministic: the same
 * seed always produces the same listings, ids, prices and stock, so re-running the seed
 * updates rows in place instead of creating new ones.
 */
import type { CombinationPart } from '../../src/modules/catalog/domain/variation.js';
import {
  ATTRIBUTES,
  CATALOG,
  CLASSIC_LISTINGS,
  COLOR_HEX,
  type LeafSpec,
  PALETTE,
  type RootSpec,
} from './data.js';

export const TARGET_LISTINGS = 300;

export interface SeedAttribute {
  attributeId: string;
  value: string;
  valueNumber: number | null;
}

export interface SeedVariation {
  combination: CombinationPart[];
  stock: number;
  /** Fill color for this variation's picture, when it has a color. */
  hex: string | null;
}

export interface SeedListing {
  id: string;
  seller: number;
  categoryId: string;
  title: string;
  description: string;
  /** Major units of COP. */
  price: number;
  originalPrice: number | null;
  condition: 'new' | 'used';
  stock: number;
  sold: number;
  /** How long ago it was listed, so "newest" has a real order. */
  daysAgo: number;
  attributes: SeedAttribute[];
  variations: SeedVariation[];
  hex: string;
  /** true for the 40 v0.1 listings: never reset their stock or sales. */
  classic: boolean;
}

/** mulberry32: tiny deterministic PRNG. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function listingId(index: number): string {
  return `00000000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`;
}

/** Colombian-style price: rounded to thousands, ending in 900. */
function storePrice(value: number): number {
  return Math.max(900, Math.round(value / 1000) * 1000 - 100);
}

function numberOf(value: string): number | null {
  const match = /^(\d+(?:,\d+)?)/.exec(value);
  return match ? Number(match[1]!.replace(',', '.')) : null;
}

const MODELS = ['Lite', 'Pro', 'Max', 'Plus', 'Air', 'One', 'Go', 'Neo', 'Sport', 'Classic'];

export function leaves(): { root: RootSpec; leaf: LeafSpec }[] {
  return CATALOG.flatMap((root) => root.leaves.map((leaf) => ({ root, leaf })));
}

export function generateListings(): SeedListing[] {
  const random = prng(20261204);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const between = (min: number, max: number) => min + random() * (max - min);
  const byId = new Map(leaves().map(({ leaf }) => [leaf.id, leaf]));
  const listings: SeedListing[] = [];

  const attributesFor = (leaf: LeafSpec, brand: string, model: string | null): SeedAttribute[] => {
    const values: SeedAttribute[] = [{ attributeId: 'brand', value: brand, valueNumber: null }];
    if (model) values.push({ attributeId: 'model', value: model, valueNumber: null });
    for (const [attributeId, pool] of Object.entries(leaf.attrs ?? {})) {
      const value = pick(pool);
      values.push({ attributeId, value, valueNumber: numberOf(value) });
    }
    return values;
  };

  const variationsFor = (leaf: LeafSpec, condition: 'new' | 'used'): SeedVariation[] => {
    if (!leaf.variation || condition === 'used') return [];
    // Each listing offers a random subset of the values, so combinations differ by listing.
    const axes = Object.entries(leaf.variation).map(([attributeId, pool]) => {
      const subset = pool.filter(() => random() < 0.75);
      return [attributeId, subset.length > 0 ? subset : [pool[0]!]] as const;
    });
    let combinations: CombinationPart[][] = [[]];
    for (const [attributeId, values] of axes) {
      combinations = combinations.flatMap((combo) =>
        values.map((value) => [...combo, { attributeId, value }]),
      );
    }
    return combinations.map((combination) => {
      const color = combination.find((part) => part.attributeId === 'color')?.value;
      // About one combination in six is sold out, to show disabled options.
      return {
        combination,
        stock: random() < 0.17 ? 0 : Math.floor(between(1, 15)),
        hex: color ? (COLOR_HEX[color] ?? null) : null,
      };
    });
  };

  const description = (title: string, attributes: SeedAttribute[], names: Map<string, string>) =>
    [
      `${title}.`,
      '',
      'Características destacadas:',
      ...attributes.map((a) => `• ${names.get(a.attributeId) ?? a.attributeId}: ${a.value}`),
      '',
      'Publicación de demostración de MercadoRestringido. No es un producto real y toda compra es simulada.',
    ].join('\n');

  const names = new Map(ATTRIBUTES.map((a) => [a.id, a.name]));

  const finish = (listing: Omit<SeedListing, 'stock' | 'description'> & { stock: number }) => {
    const stock =
      listing.variations.length > 0
        ? listing.variations.reduce((sum, v) => sum + v.stock, 0)
        : listing.stock;
    listings.push({
      ...listing,
      stock,
      description: description(listing.title, listing.attributes, names),
    });
  };

  // 1. The classic v0.1 listings keep their ids, titles and prices.
  for (const [
    index,
    [categoryId, title, price, stock, condition, brand],
  ] of CLASSIC_LISTINGS.entries()) {
    const leaf = byId.get(categoryId)!;
    finish({
      id: listingId(index),
      seller: leaf.seller,
      categoryId,
      title,
      price,
      originalPrice: null,
      condition,
      stock,
      sold: 0,
      daysAgo: 30 + index,
      attributes: attributesFor(leaf, brand, null),
      variations: variationsFor(leaf, condition),
      hex: PALETTE[index % PALETTE.length]!,
      classic: true,
    });
  }

  // 2. Generated listings, spread round-robin over the leaf categories.
  const allLeaves = leaves().map(({ leaf }) => leaf);
  for (let index = CLASSIC_LISTINGS.length; index < TARGET_LISTINGS; index++) {
    const leaf = allLeaves[index % allLeaves.length]!;
    const brand = pick(leaf.brands);
    const model = `${pick(MODELS)} ${Math.floor(between(2, 20))}`;
    const kind = pick(leaf.kinds);
    const condition = random() < 0.08 ? 'used' : 'new';
    const attributes = attributesFor(leaf, brand, model);
    const suffix = leaf.titleAttr
      ? attributes.find((a) => a.attributeId === leaf.titleAttr)?.value
      : undefined;
    const unit = leaf.titleAttr === 'screen' ? '"' : '';
    const title = [kind, brand, model, suffix ? `${suffix}${unit}` : '']
      .filter(Boolean)
      .join(' ')
      .concat(condition === 'used' ? ', usado' : '');
    const price = storePrice(between(leaf.price[0], leaf.price[1]));
    const discounted = condition === 'new' && random() < 0.25;
    finish({
      id: listingId(index),
      seller: leaf.seller,
      categoryId: leaf.id,
      title,
      price,
      originalPrice: discounted ? storePrice(price / (1 - between(0.1, 0.4))) : null,
      condition,
      stock: condition === 'used' ? 1 : Math.floor(between(1, 120)),
      sold: Math.floor(random() ** 2 * 400),
      daysAgo: Math.floor(between(0, 60)),
      attributes,
      variations: variationsFor(leaf, condition),
      hex: PALETTE[index % PALETTE.length]!,
      classic: false,
    });
  }
  return listings;
}
