/** Largest upload accepted (bytes). Bigger files are cut off while streaming. */
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024;
/** Shortest side a listing picture may have, like large marketplaces ask for. */
export const MIN_PICTURE_SIDE = 500;
/** Stored pictures fit in this square (never enlarged). */
export const MAX_PICTURE_SIDE = 1200;
/** Decoded size limit: refuses "decompression bombs" before they use the memory. */
export const MAX_PICTURE_PIXELS = 50_000_000;
/** Raster formats we accept (SVG and PDF are not pictures of a product). */
export const ACCEPTED_FORMATS = ['jpeg', 'png', 'webp', 'gif', 'avif', 'heif', 'tiff'] as const;

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Public URL folder of a seller's uploads: /api/files/listings/<sellerId>/ */
export function sellerPicturePrefix(sellerId: string): string {
  if (!SAFE_ID.test(sellerId)) throw new RangeError(`Unexpected user id "${sellerId}"`);
  return `/api/files/listings/${sellerId}/`;
}

const OWN_PICTURE = /^\/api\/files\/listings\/([A-Za-z0-9_-]{1,64})\/([0-9a-f-]{36})\.webp$/;

/** The file part of a seller's own picture URL, or null when the URL is someone else's. */
export function ownPictureFile(sellerId: string, url: string): string | null {
  const match = OWN_PICTURE.exec(url);
  return match && match[1] === sellerId ? `listings/${sellerId}/${match[2]}.webp` : null;
}
