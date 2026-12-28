// Public API of the notifications module (the bell: in-app notifications over SSE). Other
// modules import only from this file; they never call it: it listens to their events.
export { NotificationsModule } from './notifications.module.js';
export { NotificationService } from './application/notification.service.js';
