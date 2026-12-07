import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  BecomeSellerSchema,
  type ProfileDto,
  type UpdateProfileInput,
  UpdateProfileSchema,
} from '@mr/contracts';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import { ProfileService } from '../application/profile.service.js';
import { type AuthUser, CurrentUser, RequireVerifiedEmail, SessionGuard } from './session.guard.js';

@ApiTags('identity')
@ApiCookieAuth()
@Controller({ path: 'me', version: '1' })
@UseGuards(SessionGuard)
export class MeController {
  constructor(private readonly profiles: ProfileService) {}

  @Get()
  @ApiOperation({ summary: 'The signed-in user' })
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  @Get('profile')
  @ApiOperation({ summary: 'My profile: name, nickname, phone and seller mode' })
  profile(@CurrentUser() user: AuthUser): Promise<ProfileDto> {
    return this.profiles.get(user.id);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Change my name, nickname or phone (409 nickname_taken)' })
  @ApiZodBody(UpdateProfileSchema)
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(UpdateProfileSchema)) input: UpdateProfileInput,
  ): Promise<ProfileDto> {
    return this.profiles.update(user.id, input);
  }

  @Post('seller')
  @HttpCode(HttpStatus.OK)
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Turn seller mode on (idempotent; needs a verified email)' })
  @ApiZodBody(BecomeSellerSchema)
  becomeSeller(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(BecomeSellerSchema)) _input: unknown,
  ): Promise<ProfileDto> {
    return this.profiles.becomeSeller(user.id);
  }
}
