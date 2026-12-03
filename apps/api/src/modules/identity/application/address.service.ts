import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AddressDto, AddressInput } from '@mr/contracts';
import type { Address } from '@mr/db';
import { ENV, type Env } from '../../../config/env.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';

export const MAX_ADDRESSES_PER_USER = 10;

/** Shipping addresses of the signed-in user. Every query is scoped to its owner. */
@Injectable()
export class AddressService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(userId: string): Promise<AddressDto[]> {
    const rows = await this.prisma.client.address.findMany({
      where: { userId },
      orderBy: [{ isDefaultShipping: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(toDto);
  }

  /** Someone else's address answers 404: we never confirm it exists. */
  async get(userId: string, addressId: string): Promise<AddressDto> {
    const row = await this.prisma.client.address.findFirst({ where: { id: addressId, userId } });
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'address_not_found', 'Address not found.');
    }
    return toDto(row);
  }

  /** The first address becomes the default shipping address. */
  async create(userId: string, input: AddressInput): Promise<AddressDto> {
    const row = await this.prisma.client.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES_PER_USER) {
        throw new DomainProblem(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'address_limit',
          `You can save up to ${MAX_ADDRESSES_PER_USER} addresses.`,
        );
      }
      return tx.address.create({
        data: {
          userId,
          contactName: input.contactName,
          contactPhone: input.contactPhone,
          streetName: input.streetName,
          streetNumber: input.streetNumber,
          zipCode: input.zipCode ?? null,
          country: this.env.SITE_COUNTRY,
          city: input.city,
          state: input.state,
          label: input.label ?? null,
          apartment: input.apartment ?? null,
          references: input.references ?? null,
          isDefaultShipping: count === 0,
        },
      });
    });
    return toDto(row);
  }
}

function toDto(row: Address): AddressDto {
  return {
    id: row.id,
    contactName: row.contactName,
    contactPhone: row.contactPhone,
    streetName: row.streetName,
    streetNumber: row.streetNumber,
    city: row.city,
    state: row.state,
    country: row.country,
    isDefaultShipping: row.isDefaultShipping,
    ...(row.zipCode ? { zipCode: row.zipCode } : {}),
    ...(row.label ? { label: row.label } : {}),
    ...(row.apartment ? { apartment: row.apartment } : {}),
    ...(row.references ? { references: row.references } : {}),
  };
}
