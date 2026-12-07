import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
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

/** A malformed id answers 404, like an address that is not yours. */
const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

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

  @Put(':id')
  @ApiOperation({ summary: 'Replace one of my addresses (past orders keep their copy)' })
  @ApiZodBody(AddressInputSchema)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(AddressInputSchema)) input: AddressInput,
  ): Promise<AddressDto> {
    return this.addresses.update(user.id, id, input);
  }

  @Post(':id/default')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Make one of my addresses the default shipping address' })
  setDefault(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string): Promise<AddressDto> {
    return this.addresses.setDefault(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete one of my addresses (the next one becomes the default)' })
  remove(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string): Promise<void> {
    return this.addresses.remove(user.id, id);
  }
}
