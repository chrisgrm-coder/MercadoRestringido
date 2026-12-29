// Public API of the messaging module (buyer–seller messages after the sale). Other modules
// import only from this file.
export { MessagingModule } from './messaging.module.js';
export { MESSAGE_SENT, type MessageSentPayload } from './application/messaging-events.js';
