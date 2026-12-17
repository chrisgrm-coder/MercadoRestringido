import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CreateListingInput,
  ListingDetailDto,
  MoneyDto,
  SellerListingDto,
  SellerListingPageDto,
  SellerListingQuery,
  UpdateListingInput,
} from '@mr/contracts';
import { Prisma } from '@mr/db';
import type { Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { findContactInfo } from '../../../shared/moderation/contact-info.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  type CategoryAttributeRule,
  checkAttributes,
  checkVariations,
  ListingRuleError,
  type ListingStatus,
  nextStatus,
  type StatusAction,
} from '../domain/listing-rules.js';
import { isFreeShipping } from '../../../shared/site/shipping.js';
import { type CombinationPart, variationLabel } from '../domain/variation.js';
import { CatalogQueryService } from './catalog-query.service.js';
import { FeeSchedule } from './fee-schedule.js';
import { PictureStore } from './picture-store.js';
import { appendListingChanged } from './listing-events.js';
import { toMoney } from './listing-pricing.js';

/** Codes that are conflicts with the listing's state; every other rule is a 422. */
const CONFLICT_CODES = new Set(['listing_closed', 'no_stock', 'listing_has_sales']);

/**
 * The seller's side of the catalog: publish, edit, pause, reactivate and close listings, and
 * list them with their fees. Every use case checks that the listing is the caller's; someone
 * else's listing answers 404 like a missing one.
 */
@Injectable()
export class SellerListingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly fees: FeeSchedule,
    private readonly query: CatalogQueryService,
    private readonly pictures: PictureStore,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(sellerId: string, input: CreateListingInput): Promise<ListingDetailDto> {
    const category = await this.fees.leafCategory(input.categoryId);
    rejectContactInfo(input.title, input.description);
    const price = this.siteMoney(input.price);
    const originalPrice = input.originalPrice ? this.siteMoney(input.originalPrice) : null;
    checkDiscount(price, originalPrice);
    await this.pictures.assertUsable(sellerId, [
      ...input.pictures,
      ...input.variations.flatMap((variation) => variation.pictureUrl ?? []),
    ]);
    const rules = await this.attributeRules(category.id);
    const { attributes, variations } = applyRules(() => ({
      attributes: checkAttributes(rules, input.attributes),
      variations: checkVariations(rules, input.variations),
    }));
    const availableQuantity =
      variations.length > 0
        ? variations.reduce((sum, variation) => sum + variation.availableQuantity, 0)
        : input.availableQuantity;
    if (!availableQuantity) {
      throw new DomainProblem(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'stock_required',
        'Say how many units you have to sell.',
      );
    }

    const listing = await this.prisma.client.$transaction(async (tx) => {
      const row = await tx.listing.create({
        data: {
          sellerId,
          categoryId: category.id,
          title: input.title,
          description: input.description,
          priceMinor: price.amount,
          originalPriceMinor: originalPrice?.amount ?? null,
          currency: price.currency,
          availableQuantity,
          condition: input.condition,
          listingType: input.listingType,
          status: 'active',
          createdAt: this.clock.now(),
          pictures: { create: input.pictures.map((url, position) => ({ url, position })) },
          attributes: { create: attributes },
          variations: {
            create: variations.map((variation) => ({
              combination: variation.combination as unknown as Prisma.InputJsonValue,
              combinationKey: variation.combinationKey,
              availableQuantity: variation.availableQuantity,
              pictureUrl: variation.pictureUrl,
            })),
          },
        },
        select: { id: true },
      });
      await appendListingChanged(this.outbox, tx, row.id);
      return row;
    });
    return this.query.detail(listing.id);
  }

  async update(
    sellerId: string,
    listingId: string,
    input: UpdateListingInput,
  ): Promise<ListingDetailDto> {
    const listing = await this.owned(sellerId, listingId);
    if (listing.status === 'closed')
      throw problem(
        new ListingRuleError('listing_closed', 'A closed listing cannot change; publish again.'),
      );
    const locked =
      (input.title !== undefined && input.title !== listing.title) ||
      (input.condition !== undefined && input.condition !== listing.condition);
    if (locked && listing.soldQuantity > 0) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'listing_has_sales',
        'The title and condition cannot change once the listing has sales.',
      );
    }
    rejectContactInfo(input.title ?? '', input.description ?? '');

    const price = input.price
      ? this.siteMoney(input.price)
      : toMoney(listing.priceMinor, listing.currency);
    let originalPrice: Money | null;
    if (input.originalPrice !== undefined) {
      originalPrice = input.originalPrice ? this.siteMoney(input.originalPrice) : null;
      checkDiscount(price, originalPrice);
    } else {
      // Raising the price above the old "before" price ends the discount.
      const current =
        listing.originalPriceMinor === null
          ? null
          : toMoney(listing.originalPriceMinor, listing.currency);
      originalPrice = current && current.greaterThan(price) ? current : null;
    }

    const hasVariations = listing.variations.length > 0;
    if (input.availableQuantity !== undefined && hasVariations) {
      throw new DomainProblem(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'use_variation_stock',
        'This listing has variations: change the stock of each one.',
      );
    }
    const variationIds = new Set(listing.variations.map((variation) => variation.id));
    if (input.variations?.some((variation) => !variationIds.has(variation.id))) {
      throw new DomainProblem(
        HttpStatus.NOT_FOUND,
        'variation_not_found',
        'This listing has no such variation.',
      );
    }
    if (input.pictures) {
      await this.pictures.assertUsable(sellerId, input.pictures, listing.pictureUrls);
    }
    const attributes =
      input.attributes &&
      applyRules(() => checkAttributes(listing.attributeRules, input.attributes!));

    await this.prisma.client.$transaction(async (tx) => {
      for (const variation of input.variations ?? []) {
        await tx.listingVariation.update({
          where: { id: variation.id },
          data: { availableQuantity: variation.availableQuantity },
        });
      }
      let availableQuantity = input.availableQuantity;
      if (input.variations?.length) {
        const { _sum } = await tx.listingVariation.aggregate({
          where: { listingId },
          _sum: { availableQuantity: true },
        });
        availableQuantity = _sum.availableQuantity ?? 0;
      }
      if (attributes) {
        await tx.listingAttribute.deleteMany({ where: { listingId } });
        await tx.listingAttribute.createMany({
          data: attributes.map((attribute) => ({ listingId, ...attribute })),
        });
      }
      if (input.pictures) {
        await tx.listingPicture.deleteMany({ where: { listingId } });
        await tx.listingPicture.createMany({
          data: input.pictures.map((url, position) => ({ listingId, url, position })),
        });
      }
      await tx.listing.update({
        where: { id: listingId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.condition !== undefined ? { condition: input.condition } : {}),
          ...(input.listingType !== undefined ? { listingType: input.listingType } : {}),
          ...(availableQuantity !== undefined ? { availableQuantity } : {}),
          priceMinor: price.amount,
          originalPriceMinor: originalPrice?.amount ?? null,
        },
      });
      await appendListingChanged(this.outbox, tx, listingId);
    });
    return this.query.detail(listingId);
  }

  /** Pause, reactivate or close. Repeating the current state changes nothing. */
  async changeStatus(
    sellerId: string,
    listingId: string,
    action: StatusAction,
  ): Promise<ListingDetailDto> {
    const listing = await this.owned(sellerId, listingId);
    let status: ListingStatus;
    try {
      status = nextStatus(listing.status, action, listing.availableQuantity);
    } catch (error) {
      if (error instanceof ListingRuleError) throw problem(error);
      throw error;
    }
    if (status !== listing.status) {
      await this.prisma.client.$transaction(async (tx) => {
        // Conditional on the state we read, so two clicks cannot interleave.
        const changed = await tx.listing.updateMany({
          where: { id: listingId, status: listing.status },
          data: { status },
        });
        if (changed.count > 0) await appendListingChanged(this.outbox, tx, listingId);
      });
    }
    return this.query.detail(listingId);
  }

  /** "Mis publicaciones": newest first, with per-status counts for the tabs. */
  async listMine(sellerId: string, query: SellerListingQuery): Promise<SellerListingPageDto> {
    const where: Prisma.ListingWhereInput = {
      sellerId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [total, rows, groups, attributeNames] = await Promise.all([
      this.prisma.client.listing.count({ where }),
      this.prisma.client.listing.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          pictures: { orderBy: { position: 'asc' }, take: 1 },
          variations: { orderBy: { id: 'asc' } },
          category: { select: { parentId: true } },
        },
      }),
      this.prisma.client.listing.groupBy({
        by: ['status'],
        where: { sellerId },
        _count: { _all: true },
      }),
      this.prisma.client.attribute.findMany({ select: { id: true, name: true } }),
    ]);
    const names = new Map(attributeNames.map((attribute) => [attribute.id, attribute.name]));
    const prices = rows.map((row) => toMoney(row.priceMinor, row.currency));
    const fees = await this.fees.feesFor(
      rows.map((row, index) => ({
        listingType: row.listingType,
        feeCategoryIds: [row.categoryId, ...(row.category.parentId ? [row.category.parentId] : [])],
        price: prices[index]!,
      })),
    );
    const count = (status: string) =>
      groups.find((group) => group.status === status)?._count._all ?? 0;
    return {
      items: rows.map((row, index): SellerListingDto => ({
        id: row.id,
        title: row.title,
        status: row.status as SellerListingDto['status'],
        listingType: row.listingType as SellerListingDto['listingType'],
        categoryId: row.categoryId,
        price: prices[index]!.toJSON(),
        originalPrice:
          row.originalPriceMinor === null
            ? null
            : toMoney(row.originalPriceMinor, row.currency).toJSON(),
        availableQuantity: row.availableQuantity,
        soldQuantity: row.soldQuantity,
        pictureUrl: row.pictures[0]?.url ?? null,
        fee: fees[index]!.fee.toJSON(),
        net: fees[index]!.net.toJSON(),
        freeShipping: isFreeShipping(prices[index]!),
        variations: row.variations.map((variation) => ({
          id: variation.id,
          label: variationLabel(variation.combination as unknown as CombinationPart[], names),
          availableQuantity: variation.availableQuantity,
        })),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      page: query.page,
      limit: query.limit,
      total,
      counts: { active: count('active'), paused: count('paused'), closed: count('closed') },
    };
  }

  private async owned(sellerId: string, listingId: string) {
    const row = await this.prisma.client.listing.findFirst({
      where: { id: listingId, sellerId },
      include: {
        variations: { select: { id: true, pictureUrl: true } },
        pictures: { select: { url: true } },
      },
    });
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'listing_not_found', 'Listing not found.');
    }
    return {
      ...row,
      status: row.status as ListingStatus,
      /** Pictures the listing already shows (seeded ones included) may be kept on edit. */
      pictureUrls: new Set([
        ...row.pictures.map((picture) => picture.url),
        ...row.variations.flatMap((variation) => variation.pictureUrl ?? []),
      ]),
      attributeRules: await this.attributeRules(row.categoryId),
    };
  }

  private async attributeRules(categoryId: string): Promise<CategoryAttributeRule[]> {
    const links = await this.prisma.client.categoryAttribute.findMany({
      where: { categoryId },
      orderBy: { position: 'asc' },
      include: { attribute: true },
    });
    return links.map((link) => ({
      id: link.attributeId,
      name: link.attribute.name,
      type: link.attribute.type,
      required: link.required,
      isVariation: link.isVariation,
    }));
  }

  /** Prices are in the site currency and positive. */
  private siteMoney(value: MoneyDto): Money {
    if (value.currency !== this.env.SITE_CURRENCY) {
      throw new DomainProblem(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'currency_not_supported',
        `Prices on this site are in ${this.env.SITE_CURRENCY}.`,
      );
    }
    const money = toMoney(BigInt(value.amount), value.currency);
    if (!money.isPositive()) {
      throw new DomainProblem(HttpStatus.UNPROCESSABLE_ENTITY, 'invalid_price', 'Enter a price.');
    }
    return money;
  }
}

/** The "before" price of a discount must be higher than the price. */
function checkDiscount(price: Money, originalPrice: Money | null): void {
  if (originalPrice && !originalPrice.greaterThan(price)) {
    throw new DomainProblem(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'invalid_original_price',
      'The previous price must be higher than the price.',
    );
  }
}

function rejectContactInfo(...texts: string[]): void {
  if (texts.some((text) => findContactInfo(text))) {
    throw new DomainProblem(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'contact_info_not_allowed',
      'Listings cannot include contact details.',
    );
  }
}

function applyRules<T>(check: () => T): T {
  try {
    return check();
  } catch (error) {
    if (error instanceof ListingRuleError) throw problem(error);
    throw error;
  }
}

function problem(error: ListingRuleError): DomainProblem {
  const status = CONFLICT_CODES.has(error.code)
    ? HttpStatus.CONFLICT
    : HttpStatus.UNPROCESSABLE_ENTITY;
  return new DomainProblem(status, error.code, error.message || 'Listing rule violated.');
}
