import { describe, expect, it } from 'vitest';
import { ownPictureFile, sellerPicturePrefix } from './pictures.js';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('ownPictureFile', () => {
  it(
    'accepts only the seller’s own uploaded WebP files',
    {
      meta: {
        validates:
          'Un vendedor solo puede usar las fotos que él mismo subió, no las de otro vendedor ni otros archivos del sitio.',
      },
    },
    () => {
      expect(ownPictureFile('seller1', `/api/files/listings/seller1/${ID}.webp`)).toBe(
        `listings/seller1/${ID}.webp`,
      );
      expect(ownPictureFile('seller2', `/api/files/listings/seller1/${ID}.webp`)).toBeNull();
      expect(ownPictureFile('seller1', '/api/files/seed/abc.svg')).toBeNull();
      expect(
        ownPictureFile('seller1', `/api/files/listings/seller1/../seller2/${ID}.webp`),
      ).toBeNull();
    },
  );
});

describe('sellerPicturePrefix', () => {
  it(
    'refuses ids that could escape the folder',
    {
      meta: {
        validates:
          'Un identificador de vendedor manipulado no permite llegar a carpetas ajenas del servidor.',
      },
    },
    () => {
      expect(sellerPicturePrefix('abcXYZ_1')).toBe('/api/files/listings/abcXYZ_1/');
      expect(() => sellerPicturePrefix('../etc')).toThrow(RangeError);
    },
  );
});
