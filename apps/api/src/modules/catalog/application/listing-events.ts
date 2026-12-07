import type { Tx } from '../../../shared/events/domain-event.js';
import type { OutboxService } from '../../../shared/events/outbox.service.js';

/** Something a shopper sees in a listing changed (stock, sales, content, status). */
export const LISTING_CHANGED = 'catalog.listing_changed';
export interface ListingChangedPayload {
  listingId: string;
}

/** Appends `catalog.listing_changed` in the transaction that changed the listing. */
export async function appendListingChanged(
  outbox: OutboxService,
  tx: Tx,
  listingId: string,
): Promise<void> {
  await outbox.append<ListingChangedPayload>(tx, {
    type: LISTING_CHANGED,
    aggregate: `listing:${listingId}`,
    payload: { listingId },
  });
}
