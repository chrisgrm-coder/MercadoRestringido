import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { WalletDto } from '@mr/contracts';
import { type AuthUser, CurrentUser, SessionGuard } from '../../identity/index.js';
import { WalletService } from '../application/wallet.service.js';

@ApiTags('wallet')
@ApiCookieAuth()
@Controller({ path: 'wallet', version: '1' })
@UseGuards(SessionGuard)
export class WalletController {
  constructor(private readonly wallets: WalletService) {}

  @Get()
  @ApiOperation({ summary: 'My money as a seller: balances and latest movements (ledger)' })
  get(@CurrentUser() user: AuthUser): Promise<WalletDto> {
    return this.wallets.wallet(user.id);
  }
}
