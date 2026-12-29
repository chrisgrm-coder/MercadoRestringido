import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { NotificationStream } from './application/notification-stream.js';
import { NotificationSubscriber } from './application/notification-subscriber.js';
import { NotificationService } from './application/notification.service.js';
import { NotificationsController } from './http/notifications.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [NotificationsController],
  providers: [NotificationService, NotificationStream, NotificationSubscriber],
})
export class NotificationsModule {}
