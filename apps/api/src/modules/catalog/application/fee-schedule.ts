import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ListingTypeQuotesDto } from '@mr/contracts';
import type { Money } from '@mr/money';
import { ENV, type Env } from '../../../config/env.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { isFreeShipping, shippingRateRange } from '../../../shared/site/shipping.js';
import {
  type FeeRule,
  LISTING_TYPES,
  type ListingType,
  pickFeeRule,
  type SaleFee,
  saleFee,
} from '../domain/fees.js';
import { installmentPlan } from '../domain/pricing.js';
import { toMoney } from './listing-pricing.js';

/** A leaf category, with the ids fee rules are matched by: [leaf, root]. */
export interface LeafCategory {
  id: string;
  name: string;
  path: { id: string; name: string }[];
  feeCategoryIds: string[];
}

/**
 * Selling fees (catalog.fee_rules) for the site currency. Rules are few and change rarely, so
 * each call reads them; the back office will edit them later.
 */
@Injectable()
export class FeeSchedule {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** 404 `category_not_found`, or 422 `category_not_leaf` (listings live in leaf categories). */
  async leafCategory(categoryId: string): Promise<LeafCategory> {
    const row = await this.prisma.client.category.findUnique({
      where: { id: categoryId },
      include: { parent: true, _count: { select: { children: true } } },
    });
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'category_not_found', 'Category not found.');
    }
    if (row._count.children > 0) {
      throw new DomainProblem(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'category_not_leaf',
        'Choose a more specific category.',
      );
    }
    const path = [...(row.parent ? [row.parent] : []), row].map(({ id, name }) => ({ id, name }));
    return {
      id: row.id,
      name: row.name,
      path,
      feeCategoryIds: [row.id, ...(row.parent ? [row.parent.id] : [])],
    };
  }

  /** Fee per unit for a listing type at a price; 500 if the currency has no default rule. */
  async feeFor(
    listingType: ListingType,
    feeCategoryIds: readonly string[],
    unitPrice: Money,
  ): Promise<SaleFee> {
    const rule = pickFeeRule(await this.rules(unitPrice.currency), listingType, feeCategoryIds);
    if (!rule) throw new Error(`No ${listingType} fee rule for ${unitPrice.currency}`);
    return saleFee(unitPrice, rule);
  }

  /** Fee per unit for many listings at once ("Mis publicaciones"). */
  async feesFor(
    listings: readonly { listingType: string; feeCategoryIds: string[]; price: Money }[],
  ): Promise<SaleFee[]> {
    const rules = await this.rules(this.env.SITE_CURRENCY);
    return listings.map((listing) => {
      const rule = pickFeeRule(rules, listing.listingType as ListingType, listing.feeCategoryIds);
      if (!rule)
        throw new Error(`No ${listing.listingType} fee rule for ${listing.price.currency}`);
      return saleFee(listing.price, rule);
    });
  }

  /** What Classic and Premium cost and offer for a unit price in a leaf category. */
  async quote(categoryId: string, priceMinor: string): Promise<ListingTypeQuotesDto> {
    const category = await this.leafCategory(categoryId);
    const price = toMoney(BigInt(priceMinor), this.env.SITE_CURRENCY);
    const rules = await this.rules(price.currency);
    const items = LISTING_TYPES.map((listingType) => {
      const rule = pickFeeRule(rules, listingType, category.feeCategoryIds);
      if (!rule) throw new Error(`No ${listingType} fee rule for ${price.currency}`);
      const { fee, fixedFee, net } = saleFee(price, rule);
      const plan = listingType === 'premium' ? installmentPlan(price) : null;
      return {
        id: listingType,
        rateBp: rule.rateBp,
        fixedFee: fixedFee?.toJSON() ?? null,
        fee: fee.toJSON(),
        net: net.toJSON(),
        installments: plan && { count: plan.count, amount: plan.amount.toJSON() },
      };
    });
    const { min, max } = shippingRateRange(price.currency);
    return {
      items,
      sellerShipping: isFreeShipping(price) ? { min: min.toJSON(), max: max.toJSON() } : null,
    };
  }

  private async rules(currency: string): Promise<FeeRule[]> {
    const rows = await this.prisma.client.feeRule.findMany({ where: { currency } });
    return rows.map((row) => ({
      listingType: row.listingType as ListingType,
      categoryId: row.categoryId,
      rateBp: row.rateBp,
      fixedFee: toMoney(row.fixedFeeMinor, row.currency),
      fixedFeeBelow: toMoney(row.fixedFeeBelowMinor, row.currency),
    }));
  }
}
