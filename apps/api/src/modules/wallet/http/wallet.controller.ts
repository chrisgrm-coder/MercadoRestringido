import { Body, Controller, Get, Headers, HttpStatus, Post, Put, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type BankAccountDto,
  type BankAccountInput,
  BankAccountInputSchema,
  type WalletDto,
  type WithdrawalDto,
  type WithdrawInput,
  WithdrawSchema,
} from '@mr/contracts';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { WalletService } from '../application/wallet.service.js';
import { WithdrawalService } from '../application/withdrawal.service.js';

@ApiTags('wallet')
@ApiCookieAuth()
@Controller({ path: 'wallet', version: '1' })
@UseGuards(SessionGuard)
export class WalletController {
  constructor(
    private readonly wallets: WalletService,
    private readonly withdrawals: WithdrawalService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My money as a seller: balances, releases, withdrawals, movements' })
  get(@CurrentUser() user: AuthUser): Promise<WalletDto> {
    return this.wallets.wallet(user.id);
  }

  @Put('bank-account')
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Save the (simulated) bank account I withdraw to' })
  @ApiZodBody(BankAccountInputSchema)
  saveBankAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(BankAccountInputSchema)) input: BankAccountInput,
  ): Promise<BankAccountDto> {
    return this.withdrawals.saveBankAccount(user.id, input);
  }

  @Post('withdrawals')
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Withdraw available money to my bank account' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique per withdrawal' })
  @ApiZodBody(WithdrawSchema)
  withdraw(
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodPipe(WithdrawSchema)) input: WithdrawInput,
  ): Promise<WithdrawalDto> {
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new DomainProblem(
        HttpStatus.BAD_REQUEST,
        'idempotency_key_required',
        'Send an Idempotency-Key header (8 to 128 characters) with every withdrawal.',
      );
    }
    return this.withdrawals.withdraw(user.id, input.amount, idempotencyKey);
  }
}
