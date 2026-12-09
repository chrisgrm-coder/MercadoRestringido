import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AddCartItemInput,
  AddCartItemSchema,
  type CartCountDto,
  type CartDto,
  type UpdateCartItemInput,
  UpdateCartItemSchema,
} from '@mr/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ENV, type Env } from '../../../config/env.js';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import { AllowGuests, type AuthUser, CurrentUser, SessionGuard } from '../../identity/index.js';
import { type CartOwner, CartService } from '../application/cart.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** httpOnly cookie that keeps a guest's cart between visits. */
export const GUEST_CART_COOKIE = 'mr_cart';
const GUEST_CART_MAX_AGE_S = 60 * 60 * 24 * 30;

/** Reads one cookie from the raw Cookie header (no cookie plugin needed for one value). */
export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      const value = rest.join('=');
      return /^[A-Za-z0-9_-]{20,100}$/.test(value) ? value : undefined;
    }
  }
  return undefined;
}

/**
 * The shopping cart, for guests and signed-in users alike. A guest's cart lives behind an
 * httpOnly cookie; after signing in, the first cart call merges it into the user's cart and
 * clears the cookie.
 */
@ApiTags('cart')
@ApiCookieAuth()
@Controller({ path: 'cart', version: '1' })
@UseGuards(SessionGuard)
@AllowGuests()
export class CartController {
  constructor(
    private readonly carts: CartService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My cart, one package per seller, with current prices and stock' })
  async view(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<CartDto> {
    const owner = this.owner(user, request, reply);
    return this.carts.view(owner);
  }

  @Get('count')
  @ApiOperation({ summary: 'Units in my cart (header badge)' })
  async count(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<CartCountDto> {
    return { count: await this.carts.count(this.owner(user, request, reply)) };
  }

  @Post('items')
  @ApiOperation({ summary: 'Add a listing to the cart (adds up if it is already there)' })
  @ApiZodBody(AddCartItemSchema)
  async add(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body(new ZodPipe(AddCartItemSchema)) input: AddCartItemInput,
  ): Promise<CartDto> {
    const change = await this.carts.add(this.owner(user, request, reply), input);
    if (change.newGuestToken) this.setGuestCookie(reply, change.newGuestToken);
    return change.cart;
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Change the quantity of an item in the cart' })
  @ApiZodBody(UpdateCartItemSchema)
  update(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Param('id', uuid) itemId: string,
    @Body(new ZodPipe(UpdateCartItemSchema)) input: UpdateCartItemInput,
  ): Promise<CartDto> {
    return this.carts.updateQuantity(this.owner(user, request, reply), itemId, input.quantity);
  }

  @Delete('items/:id')
  @ApiOperation({ summary: 'Remove an item from the cart' })
  remove(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Param('id', uuid) itemId: string,
  ): Promise<CartDto> {
    return this.carts.remove(this.owner(user, request, reply), itemId);
  }

  /**
   * Who owns the cart. A signed-in user's guest cookie is merged by the service and cleared
   * here, so the merge runs once.
   */
  private owner(
    user: AuthUser | undefined,
    request: FastifyRequest,
    reply: FastifyReply,
  ): CartOwner {
    const guestToken = readCookie(request.headers.cookie, GUEST_CART_COOKIE);
    if (user && guestToken) this.setGuestCookie(reply, '', 0);
    return { userId: user?.id, guestToken };
  }

  private setGuestCookie(reply: FastifyReply, value: string, maxAge = GUEST_CART_MAX_AGE_S) {
    const secure = this.env.BETTER_AUTH_URL.startsWith('https:') ? '; Secure' : '';
    void reply.header(
      'set-cookie',
      `${GUEST_CART_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
    );
  }
}
