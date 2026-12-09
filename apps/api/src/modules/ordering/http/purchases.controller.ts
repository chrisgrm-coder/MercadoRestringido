import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type PaymentResultDto,
  type PayPurchaseInput,
  PayPurchaseSchema,
  type PlacePurchaseInput,
  PlacePurchaseSchema,
  type PurchaseDto,
} from '@mr/contracts';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { OrderQueryService } from '../application/order-query.service.js';
import { PurchaseService } from '../application/purchase.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('ordering')
@ApiCookieAuth()
@Controller({ path: 'purchases', version: '1' })
@UseGuards(SessionGuard)
export class PurchasesController {
  constructor(
    private readonly purchases: PurchaseService,
    private readonly queries: OrderQueryService,
  ) {}

  @Post()
  @RequireVerifiedEmail()
  @ApiOperation({
    summary: 'Place a purchase ("Buy now" or the whole cart): reserves the stock until it expires',
  })
  @ApiZodBody(PlacePurchaseSchema)
  place(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(PlacePurchaseSchema)) input: PlacePurchaseInput,
  ): Promise<PurchaseDto> {
    return this.purchases.place(user.id, input);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A purchase of mine, with one pack per seller' })
  get(@CurrentUser() user: AuthUser, @Param('id', uuid) purchaseId: string): Promise<PurchaseDto> {
    return this.queries.getPurchase(user.id, purchaseId);
  }

  @Post(':id/payments')
  @HttpCode(200)
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Pay a purchase with a simulated card (see the fake PSP test names)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique per payment attempt' })
  @ApiZodBody(PayPurchaseSchema)
  pay(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) purchaseId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodPipe(PayPurchaseSchema)) card: PayPurchaseInput,
  ): Promise<PaymentResultDto> {
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new DomainProblem(
        HttpStatus.BAD_REQUEST,
        'idempotency_key_required',
        'Send an Idempotency-Key header (8 to 128 characters) with every payment attempt.',
      );
    }
    return this.purchases.pay(user.id, purchaseId, card, idempotencyKey);
  }
}
