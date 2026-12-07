import { randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PictureDto } from '@mr/contracts';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { ENV, type Env, storageDir } from '../../../config/env.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import {
  ACCEPTED_FORMATS,
  MAX_PICTURE_PIXELS,
  MAX_PICTURE_SIDE,
  MIN_PICTURE_SIDE,
  ownPictureFile,
  sellerPicturePrefix,
} from '../domain/pictures.js';

/**
 * Listing pictures on local disk (instead of an object store). Every upload is decoded and
 * re-encoded: the real format is checked (not the file name or MIME type), EXIF orientation is
 * applied, metadata such as GPS is dropped, and the result is a WebP of at most 1200 px.
 */
@Injectable()
export class PictureStore {
  private readonly root: string;

  constructor(@Inject(ENV) env: Env) {
    this.root = storageDir(env);
  }

  async save(sellerId: string, upload: Buffer): Promise<PictureDto> {
    const prefix = sellerPicturePrefix(sellerId);
    let metadata: Metadata;
    try {
      metadata = await sharp(upload, { limitInputPixels: MAX_PICTURE_PIXELS }).metadata();
    } catch {
      throw invalid();
    }
    if (!(ACCEPTED_FORMATS as readonly string[]).includes(metadata.format ?? '')) throw invalid();
    const { width, height } = metadata.autoOrient ?? metadata;
    if (!width || !height) throw invalid();
    if (Math.min(width, height) < MIN_PICTURE_SIDE) {
      throw new DomainProblem(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'picture_too_small',
        `Use a picture of at least ${MIN_PICTURE_SIDE} x ${MIN_PICTURE_SIDE} pixels.`,
      );
    }

    let output: { data: Buffer; info: OutputInfo };
    try {
      output = await sharp(upload, { limitInputPixels: MAX_PICTURE_PIXELS })
        .rotate()
        .resize({
          width: MAX_PICTURE_SIDE,
          height: MAX_PICTURE_SIDE,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw invalid();
    }

    const id = randomUUID();
    const folder = join(this.root, 'listings', sellerId);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, `${id}.webp`), output.data, { flag: 'wx' });
    return {
      id,
      url: `${prefix}${id}.webp`,
      width: output.info.width,
      height: output.info.height,
    };
  }

  /**
   * Pictures a seller may put on a listing: their own uploads that exist, or (when editing)
   * pictures the listing already has. Throws 422 `picture_not_found` otherwise.
   */
  async assertUsable(
    sellerId: string,
    urls: readonly string[],
    alreadyOnListing: ReadonlySet<string> = new Set(),
  ): Promise<void> {
    for (const url of new Set(urls)) {
      if (alreadyOnListing.has(url)) continue;
      const file = ownPictureFile(sellerId, url);
      if (!file || !(await this.exists(file))) {
        throw new DomainProblem(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'picture_not_found',
          'Upload each picture before using it on a listing.',
        );
      }
    }
  }

  private async exists(file: string): Promise<boolean> {
    try {
      await access(join(this.root, file));
      return true;
    } catch {
      return false;
    }
  }
}

function invalid(): DomainProblem {
  return new DomainProblem(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'picture_invalid',
    `Upload a JPG, PNG, WebP, GIF, AVIF or HEIC picture.`,
  );
}
