/** The checkout URL for buying a listing (and the chosen variation, if it has them). */
export function checkoutHref(listingId: string, quantity: number, variationId?: string): string {
  const query = new URLSearchParams({ listing: listingId, qty: String(quantity) });
  if (variationId) query.set('variation', variationId);
  return `/checkout?${query}`;
}
