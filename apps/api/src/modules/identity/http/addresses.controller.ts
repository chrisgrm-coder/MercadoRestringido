import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AddressDto,
  type AddressInput,
  AddressInputSchema,
  type AddressListDto,
} from '@mr/contracts';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import { AddressService } from '../application/address.service.js';
import { type AuthUser, CurrentUser, SessionGuard } from './session.guard.js';

@ApiTags('identity')
@ApiCookieAuth()
@Controller({ path: 'me/addresses', version: '1' })
@UseGuards(SessionGuard)
export class AddressesController {
  constructor(private readonly addresses: AddressService) {}

  @Get()
  @ApiOperation({ summary: 'My shipping addresses (default first)' })
  async list(@CurrentUser() user: AuthUser): Promise<AddressListDto> {
    return { items: await this.addresses.list(user.id) };
  }

  @Post()
  @ApiOperation({ summary: 'Save a shipping address (the first one becomes the default)' })
  @ApiZodBody(AddressInputSchema)
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(AddressInputSchema)) input: AddressInput,
  ): Promise<AddressDto> {
    return this.addresses.create(user.id, input);
  }
}
