import {
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CheckoutQuoteDto,
  type CheckoutQuoteQuery,
  CheckoutQuoteQuerySchema,
  type OrderDto,
  type OrderListDto,
  type OrderListQuery,
  OrderListQuerySchema,
} from '@mr/contracts';
import { ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import { type AuthUser, CurrentUser, SessionGuard } from '../../identity/index.js';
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
  ) {}

  @Get('checkout/quote')
  @ApiOperation({ summary: 'Price breakdown for buying a listing (subtotal, shipping, total)' })
  @ApiZodQuery(CheckoutQuoteQuerySchema)
  quote(
    @Query(new ZodPipe(CheckoutQuoteQuerySchema)) query: CheckoutQuoteQuery,
  ): Promise<CheckoutQuoteDto> {
    return this.checkout.quote(query.listingId, query.quantity, query.variationId);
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
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) orderId: string,
  ): Promise<OrderDto> {
    return this.orders.get(user.id, orderId);
  }
}
