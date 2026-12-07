import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateListingInput,
  CreateListingSchema,
  type ListingDetailDto,
  type SellerListingPageDto,
  type SellerListingQuery,
  SellerListingQuerySchema,
  type UpdateListingInput,
  UpdateListingSchema,
} from '@mr/contracts';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  Roles,
  SessionGuard,
} from '../../identity/index.js';
import { SellerListingService } from '../application/seller-listing.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** The seller's own listings. Needs seller mode (403 `seller_mode_required`). */
@ApiTags('selling')
@ApiCookieAuth()
@Controller({ version: '1' })
@UseGuards(SessionGuard)
@Roles('seller')
export class SellerListingsController {
  constructor(private readonly listings: SellerListingService) {}

  @Get('me/listings')
  @ApiOperation({ summary: 'My listings ("Mis publicaciones") with fees and status counts' })
  @ApiZodQuery(SellerListingQuerySchema)
  mine(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(SellerListingQuerySchema)) query: SellerListingQuery,
  ): Promise<SellerListingPageDto> {
    return this.listings.listMine(user.id, query);
  }

  @Post('listings')
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Publish a listing in a leaf category' })
  @ApiZodBody(CreateListingSchema)
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(CreateListingSchema)) input: CreateListingInput,
  ): Promise<ListingDetailDto> {
    return this.listings.create(user.id, input);
  }

  @Patch('listings/:id')
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Edit my listing (title and condition lock after the first sale)' })
  @ApiZodBody(UpdateListingSchema)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateListingSchema)) input: UpdateListingInput,
  ): Promise<ListingDetailDto> {
    return this.listings.update(user.id, id, input);
  }

  @Post('listings/:id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause my listing (it disappears from search)' })
  pause(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string): Promise<ListingDetailDto> {
    return this.listings.changeStatus(user.id, id, 'pause');
  }

  @Post('listings/:id/activate')
  @HttpCode(HttpStatus.OK)
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Reactivate my paused listing (needs stock)' })
  activate(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
  ): Promise<ListingDetailDto> {
    return this.listings.changeStatus(user.id, id, 'activate');
  }

  @Post('listings/:id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close my listing for good' })
  close(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string): Promise<ListingDetailDto> {
    return this.listings.changeStatus(user.id, id, 'close');
  }
}
