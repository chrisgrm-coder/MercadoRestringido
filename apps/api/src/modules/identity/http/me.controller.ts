import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser, SessionGuard } from './session.guard.js';

@ApiTags('identity')
@ApiCookieAuth()
@Controller({ path: 'me', version: '1' })
@UseGuards(SessionGuard)
export class MeController {
  @Get()
  @ApiOperation({ summary: 'The signed-in user' })
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
