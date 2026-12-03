import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CategoryDto,
  ListingCondition,
  ListingDetailDto,
  ListingPageDto,
  ListingQuery,
  ListingSummaryDto,
} from '@mr/contracts';
import { Prisma } from '@mr/db';
import { Money, isCurrencyCode } from '@mr/money';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { IdentityReader } from '../../identity/index.js';

const SUMMARY_SELECT = {
  id: true,
  title: true,
  priceMinor: true,
  currency: true,
  condition: true,
  availableQuantity: true,
  categoryId: true,
  pictures: { select: { url: true }, orderBy: { position: 'asc' }, take: 1 },
} satisfies Prisma.ListingSelect;

type SummaryRow = Prisma.ListingGetPayload<{ select: typeof SUMMARY_SELECT }>;

/** Public, read-only catalog queries: category tree, search and listing detail. */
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

  async search(query: ListingQuery): Promise<ListingPageDto> {
    const where: Prisma.ListingWhereInput = { status: 'active' };
    if (query.q) where.title = { contains: query.q, mode: 'insensitive' };
    if (query.category) {
      // A parent category matches its own listings and those of its children.
      where.category = { OR: [{ id: query.category }, { parentId: query.category }] };
    }
    const orderBy: Prisma.ListingOrderByWithRelationInput[] = {
      relevance: [{ soldQuantity: 'desc' as const }, { createdAt: 'desc' as const }],
      price_asc: [{ priceMinor: 'asc' as const }],
      price_desc: [{ priceMinor: 'desc' as const }],
      newest: [{ createdAt: 'desc' as const }],
    }[query.sort];
    orderBy.push({ id: 'asc' }); // stable pagination

    const [total, rows] = await this.prisma.client.$transaction([
      this.prisma.client.listing.count({ where }),
      this.prisma.client.listing.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: SUMMARY_SELECT,
      }),
    ]);
    return { items: rows.map(toSummary), page: query.page, limit: query.limit, total };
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

export function toMoney(minor: bigint, currency: string): Money {
  if (!isCurrencyCode(currency)) throw new Error(`Unsupported currency ${currency}`);
  return Money.of(minor, currency);
}

function toSummary(row: SummaryRow): ListingSummaryDto {
  return {
    id: row.id,
    title: row.title,
    price: toMoney(row.priceMinor, row.currency).toJSON(),
    pictureUrl: row.pictures[0]?.url ?? null,
    condition: row.condition as ListingCondition,
    availableQuantity: row.availableQuantity,
    categoryId: row.categoryId,
  };
}
