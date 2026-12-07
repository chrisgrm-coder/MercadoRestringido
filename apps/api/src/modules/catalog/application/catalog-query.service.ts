import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CategoryDto,
  ListingCondition,
  ListingDetailDto,
  ListingSummaryDto,
} from '@mr/contracts';
import { Prisma } from '@mr/db';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { IdentityReader } from '../../identity/index.js';
import { listingPricing } from './listing-pricing.js';

/** The listing fields a summary card needs. */
type SummaryRow = Prisma.ListingGetPayload<{
  select: {
    id: true;
    title: true;
    priceMinor: true;
    originalPriceMinor: true;
    currency: true;
    condition: true;
    availableQuantity: true;
    categoryId: true;
    pictures: { select: { url: true } };
  };
}>;

/** Public, read-only catalog queries: category tree and listing detail (search: module search). */
@Injectable()
export class CatalogQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityReader,
  ) {}

  async categoryTree(): Promise<CategoryDto[]> {
    const rows = await this.prisma.client.category.findMany({ orderBy: { position: 'asc' } });
    const roots = rows.filter((c) => c.parentId === null);
    return roots.map((root) => ({
      id: root.id,
      name: root.name,
      parentId: null,
      children: rows
        .filter((c) => c.parentId === root.id)
        .map((c) => ({ id: c.id, name: c.name, parentId: c.parentId })),
    }));
  }

  async detail(id: string): Promise<ListingDetailDto> {
    const row = await this.prisma.client.listing.findUnique({
      where: { id },
      include: {
        pictures: { orderBy: { position: 'asc' } },
        category: { include: { parent: true } },
      },
    });
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'listing_not_found', 'Listing not found.');
    }
    const seller = (await this.identity.publicProfiles([row.sellerId])).get(row.sellerId);
    const { category } = row;
    return {
      ...toSummary({ ...row, pictures: row.pictures.slice(0, 1) }),
      description: row.description,
      soldQuantity: row.soldQuantity,
      status: row.status as ListingDetailDto['status'],
      pictures: row.pictures.map((p) => p.url),
      categoryPath: [
        ...(category.parent ? [{ id: category.parent.id, name: category.parent.name }] : []),
        { id: category.id, name: category.name },
      ],
      seller: seller ?? { id: row.sellerId, nickname: 'USER' },
    };
  }
}

function toSummary(row: SummaryRow): ListingSummaryDto {
  const pricing = listingPricing(row);
  return {
    id: row.id,
    title: row.title,
    price: pricing.price.toJSON(),
    originalPrice: pricing.originalPrice?.toJSON() ?? null,
    discountPercent: pricing.discountPercent,
    freeShipping: pricing.freeShipping,
    pictureUrl: row.pictures[0]?.url ?? null,
    condition: row.condition as ListingCondition,
    availableQuantity: row.availableQuantity,
    categoryId: row.categoryId,
  };
}
