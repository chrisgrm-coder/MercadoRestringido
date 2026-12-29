import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  type MarkNotificationsReadInput,
  MarkNotificationsReadSchema,
  type NotificationsDto,
  type NotificationsQuery,
  NotificationsQuerySchema,
  type UnreadNotificationsDto,
} from '@mr/contracts';
import type { FastifyReply } from 'fastify';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../../../shared/http/zod.js';
import { type AuthUser, CurrentUser, SessionGuard } from '../../identity/index.js';
import { NotificationStream } from '../application/notification-stream.js';
import { NotificationService } from '../application/notification.service.js';

/** Keeps proxies from closing a quiet stream. */
const HEARTBEAT_MS = 25_000;

@ApiTags('notifications')
@ApiCookieAuth()
@Controller({ path: 'notifications', version: '1' })
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly stream: NotificationStream,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My notifications, newest first, with the unread count' })
  @ApiZodQuery(NotificationsQuerySchema)
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(NotificationsQuerySchema)) query: NotificationsQuery,
  ): Promise<NotificationsDto> {
    return this.notifications.list(user.id, query);
  }

  @Get('unread')
  @ApiOperation({ summary: 'How many of my notifications are unread (the bell)' })
  async unread(@CurrentUser() user: AuthUser): Promise<UnreadNotificationsDto> {
    return { unread: await this.notifications.unread(user.id) };
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark some of my notifications as read' })
  @ApiZodBody(MarkNotificationsReadSchema)
  async markRead(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(MarkNotificationsReadSchema)) input: MarkNotificationsReadInput,
  ): Promise<UnreadNotificationsDto> {
    return { unread: await this.notifications.markRead(user.id, input.ids) };
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all my notifications as read' })
  async markAllRead(@CurrentUser() user: AuthUser): Promise<UnreadNotificationsDto> {
    return { unread: await this.notifications.markRead(user.id) };
  }

  @Get('stream')
  @ApiProduces('text/event-stream')
  @ApiOperation({
    summary: 'Server-sent events: `unread` with my unread count, now and on every change',
  })
  async live(@CurrentUser() user: AuthUser, @Res() reply: FastifyReply): Promise<void> {
    reply.hijack();
    const response = reply.raw;
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    let sending = Promise.resolve();
    const push = () => {
      sending = sending
        .then(async () => {
          const unread = await this.notifications.unread(user.id);
          if (!response.writableEnded) {
            response.write(`event: unread\ndata: ${JSON.stringify({ unread })}\n\n`);
          }
        })
        .catch(() => undefined); // the next change or reconnect sends a fresh count
    };
    response.write('retry: 5000\n\n');
    const subscription = this.stream.changesOf(user.id).subscribe(push);
    const heartbeat = setInterval(() => response.write(': ping\n\n'), HEARTBEAT_MS);
    // The response closes when the browser goes away (the request closes once it is read).
    response.on('close', () => {
      subscription.unsubscribe();
      clearInterval(heartbeat);
    });
    push();
  }
}
