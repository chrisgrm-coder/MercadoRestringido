import { Injectable } from '@nestjs/common';
import type { ShippingDestinationDto } from '@mr/contracts';
import {
  DEFAULT_DEPARTMENT,
  type ShippingZone,
  zoneBetween,
} from '../../../shared/site/colombia.js';
import { IdentityReader } from '../../identity/index.js';

/** Looks up the zone between each seller and a destination, which sets price and delivery time. */
@Injectable()
export class ShippingQuoter {
  constructor(private readonly identity: IdentityReader) {}

  /** Where to quote to before the buyer chooses an address: their default one, or the capital. */
  async destinationFor(buyerId: string | null | undefined): Promise<ShippingDestinationDto> {
    const address = buyerId
      ? (await this.identity.defaultAddresses([buyerId])).get(buyerId)
      : undefined;
    return address
      ? { state: address.state, estimated: false }
      : { state: DEFAULT_DEPARTMENT, estimated: true };
  }

  /** Sellers ship from their default address; without one, from the capital. */
  async zones(sellerIds: readonly string[], state: string): Promise<Map<string, ShippingZone>> {
    const origins = await this.identity.defaultAddresses(sellerIds);
    return new Map(
      sellerIds.map((id) => [id, zoneBetween(origins.get(id)?.state ?? DEFAULT_DEPARTMENT, state)]),
    );
  }
}
