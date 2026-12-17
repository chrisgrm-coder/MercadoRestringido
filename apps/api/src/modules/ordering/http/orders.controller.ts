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
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CancelOrderInput,
  CancelOrderSchema,
  type CheckoutQuoteDto,
  type CheckoutQuoteQuery,
  CheckoutQuoteQuerySchema,
  type OrderDto,
  type OrderListDto,
  type OrderListQuery,
  OrderListQuerySchema,
} from '@mr/contracts';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { OrderCancellationService } from '../application/order-cancellation.service.js';
import { PurchaseService } from '../application/purchase.service.js';
import { OrderQueryService } from '../application/order-query.service.js';

@ApiTags('ordering')
@ApiCookieAuth()
@Controller({ version: '1' })
@UseGuards(SessionGuard)
export class OrdersController {
  constructor(
    private readonly checkout: PurchaseService,
    private readonly orders: OrderQueryService,
    private readonly cancellations: OrderCancellationService,
  ) {}

  @Get('checkout/quote')
  @ApiOperation({ summary: 'Price breakdown for buying a listing (subtotal, shipping, total)' })
  @ApiZodQuery(CheckoutQuoteQuerySchema)
  quote(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(CheckoutQuoteQuerySchema)) query: CheckoutQuoteQuery,
  ): Promise<CheckoutQuoteDto> {
    return this.checkout.quote(user.id, query.listingId, query.quantity, query.variationId);
  }

  @Get('orders')
  @ApiOperation({ summary: 'My purchases (role=buyer) or my sales (role=seller)' })
  @ApiZodQuery(OrderListQuerySchema)
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(OrderListQuerySchema)) query: OrderListQuery,
  ): Promise<OrderListDto> {
    return this.orders.list(user.id, query.role, query.status);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'An order of mine, as buyer or seller' })
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) orderId: string,
  ): Promise<OrderDto> {
    return this.orders.get(user.id, orderId);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @RequireVerifiedEmail()
  @ApiOperation({
    summary: 'Cancel a paid order of mine (bought or sold) before it ships; the buyer is refunded',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique per attempt' })
  @ApiZodBody(CancelOrderSchema)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) orderId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodPipe(CancelOrderSchema)) input: CancelOrderInput,
  ): Promise<OrderDto> {
    // Required like every money-moving call; an order is refunded once anyway.
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new DomainProblem(
        HttpStatus.BAD_REQUEST,
        'idempotency_key_required',
        'Send an Idempotency-Key header (8 to 128 characters) with every cancellation.',
      );
    }
    return this.cancellations.cancel(user.id, orderId, input.reason);
  }
}
