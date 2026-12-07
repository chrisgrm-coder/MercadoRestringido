import { Controller, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PictureDto } from '@mr/contracts';
import type { FastifyRequest } from 'fastify';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  Roles,
  SessionGuard,
} from '../../identity/index.js';
import { PictureStore } from '../application/picture-store.js';
import { MAX_PICTURE_BYTES } from '../domain/pictures.js';

@ApiTags('selling')
@ApiCookieAuth()
@Controller({ path: 'pictures', version: '1' })
@UseGuards(SessionGuard)
@Roles('seller')
export class PicturesController {
  constructor(private readonly pictures: PictureStore) {}

  @Post()
  @RequireVerifiedEmail()
  @ApiOperation({
    summary: 'Upload a listing picture (multipart field "file"; stored as WebP, max 1200 px)',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async upload(@CurrentUser() user: AuthUser, @Req() request: FastifyRequest): Promise<PictureDto> {
    return this.pictures.save(user.id, await readUpload(request));
  }
}

/** The uploaded file's bytes: 422 `picture_required` without one, 413 `picture_too_large`. */
async function readUpload(request: FastifyRequest): Promise<Buffer> {
  try {
    const file = await request.file();
    if (!file) throw missing();
    return await file.toBuffer();
  } catch (error) {
    if (error instanceof DomainProblem) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new DomainProblem(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'picture_too_large',
        `Pictures can weigh up to ${MAX_PICTURE_BYTES / 1024 / 1024} MB.`,
      );
    }
    if (code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') throw missing();
    throw error;
  }
}

function missing(): DomainProblem {
  return new DomainProblem(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'picture_required',
    'Send the picture as multipart/form-data in the "file" field.',
  );
}
