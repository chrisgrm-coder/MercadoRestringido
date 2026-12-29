import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { OrderingModule } from '../ordering/index.js';
import { ConversationService } from './application/conversation.service.js';
import { MessageNotifier } from './application/message-notifier.js';
import { MessagesController } from './http/messages.controller.js';

@Module({
  imports: [IdentityModule, OrderingModule],
  controllers: [MessagesController],
  providers: [ConversationService, MessageNotifier],
})
export class MessagingModule {}
