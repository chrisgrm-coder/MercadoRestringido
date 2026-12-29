import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ConversationDto,
  type MessageDto,
  type SendMessageInput,
  SendMessageSchema,
} from '@mr/contracts';
import { ApiZodBody, ZodPipe } from '../../../shared/http/zod.js';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { ConversationService } from '../application/conversation.service.js';

const packId = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('messaging')
@ApiCookieAuth()
@Controller({ path: 'packs/:id/messages', version: '1' })
@UseGuards(SessionGuard)
export class MessagesController {
  constructor(private readonly conversations: ConversationService) {}

  @Get()
  @ApiOperation({
    summary: 'The post-sale conversation of a pack I bought or sold (marks it as read)',
  })
  conversation(
    @CurrentUser() user: AuthUser,
    @Param('id', packId) id: string,
  ): Promise<ConversationDto> {
    return this.conversations.conversation(user.id, id);
  }

  @Post()
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Write to the other side of a paid pack (contact details are masked)' })
  @ApiZodBody(SendMessageSchema)
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', packId) id: string,
    @Body(new ZodPipe(SendMessageSchema)) input: SendMessageInput,
  ): Promise<MessageDto> {
    return this.conversations.send(user.id, id, input.text);
  }
}
