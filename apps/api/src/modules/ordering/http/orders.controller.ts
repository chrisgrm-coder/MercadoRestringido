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
  type CheckoutQuoteDto,
  type CheckoutQuoteQuery,
  CheckoutQuoteQuerySchema,
  type OrderDto,
  type OrderListDto,
  type OrderListQuery,
  OrderListQuerySchema,
  type PaymentResultDto,
  type PayOrderInput,
  PayOrderSchema,
  type PlaceOrderInput,
  PlaceOrderSchema,
} from '@mr/contracts';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { CheckoutService } from '../application/checkout.service.js';
import { OrderQueryService } from '../application/order-query.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('ordering')
@ApiCookieAuth()
@Controller({ version: '1' })
@UseGuards(SessionGuard)
export class OrdersController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly orders: OrderQueryService,
  ) {}

  @Get('checkout/quote')
  @ApiOperation({ summary: 'Price breakdown for buying a listing (subtotal, shipping, total)' })
  @ApiZodQuery(CheckoutQuoteQuerySchema)
  quote(
    @Query(new ZodPipe(CheckoutQuoteQuerySchema)) query: CheckoutQuoteQuery,
  ): Promise<CheckoutQuoteDto> {
    return this.checkout.quote(query.listingId, query.quantity, query.variationId);
  }

  @Post('orders')
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Place an order: reserves stock and waits for payment' })
  @ApiZodBody(PlaceOrderSchema)
  place(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(PlaceOrderSchema)) input: PlaceOrderInput,
  ): Promise<OrderDto> {
    return this.checkout.placeOrder(user.id, input);
  }

  @Post('orders/:id/payments')
  @HttpCode(200)
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Pay an order with a simulated card (see the fake PSP test names)' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Unique per payment attempt' })
  @ApiZodBody(PayOrderSchema)
  pay(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) orderId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodPipe(PayOrderSchema)) card: PayOrderInput,
  ): Promise<PaymentResultDto> {
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new DomainProblem(
        HttpStatus.BAD_REQUEST,
        'idempotency_key_required',
        'Send an Idempotency-Key header (8 to 128 characters) with every payment attempt.',
      );
    }
    return this.checkout.pay(user.id, orderId, card, idempotencyKey);
  }

  @Get('orders')
  @ApiOperation({ summary: 'My purchases (role=buyer) or my sales (role=seller)' })
  @ApiZodQuery(OrderListQuerySchema)
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(OrderListQuerySchema)) query: OrderListQuery,
  ): Promise<OrderListDto> {
    return this.orders.list(user.id, query.role);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'An order of mine, as buyer or seller' })
  get(@CurrentUser() user: AuthUser, @Param('id', uuid) orderId: string): Promise<OrderDto> {
    return this.orders.get(user.id, orderId);
  }
}
