import { Injectable, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import {
  ORDER_CANCELLED,
  ORDER_PAID,
  ORDER_REFUNDED,
  type OrderCancelledPayload,
  type OrderPaidPayload,
  type OrderRefundedPayload,
  PURCHASE_PAID,
  type PurchasePaidPayload,
} from '../../ordering/index.js';
import { PAYMENT_UPDATED, type PaymentUpdatedPayload } from '../../payments/index.js';
import {
  QUESTION_ANSWERED,
  QUESTION_ASKED,
  type QuestionAnsweredPayload,
  type QuestionAskedPayload,
} from '../../questions/index.js';
import { MESSAGE_SENT, type MessageSentPayload } from '../../messaging/index.js';
import { SHIPMENT_UPDATED, type ShipmentUpdatedPayload } from '../../shipping/index.js';
import {
  MONEY_RELEASED,
  type MoneyReleasedPayload,
  WITHDRAWAL_RESOLVED,
  type WithdrawalResolvedPayload,
} from '../../wallet/index.js';
import * as rules from '../domain/notification-rules.js';
import type { NotificationDraft } from '../domain/notification-rules.js';
import { NotificationService } from './notification.service.js';

/** Turns what happened in the other modules into notifications for the people involved. */
@Injectable()
export class NotificationSubscriber implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly notifications: NotificationService,
  ) {}

  onModuleInit(): void {
    this.on<OrderPaidPayload>(ORDER_PAID, 'sale_paid', rules.salePaid);
    this.on<PurchasePaidPayload>(PURCHASE_PAID, 'purchase_paid', rules.purchasePaid);
    this.on<PaymentUpdatedPayload>(PAYMENT_UPDATED, 'payment_settled', rules.paymentSettled);
    this.on<ShipmentUpdatedPayload>(SHIPMENT_UPDATED, 'package_moved', rules.packageMoved);
    this.on<OrderCancelledPayload>(ORDER_CANCELLED, 'order_cancelled', rules.orderCancelled);
    this.on<OrderRefundedPayload>(ORDER_REFUNDED, 'order_refunded', rules.orderRefunded);
    this.on<QuestionAskedPayload>(QUESTION_ASKED, 'question_asked', rules.questionAsked);
    this.on<QuestionAnsweredPayload>(
      QUESTION_ANSWERED,
      'question_answered',
      rules.questionAnswered,
    );
    this.on<MessageSentPayload>(MESSAGE_SENT, 'message_sent', rules.messageSent);
    this.on<MoneyReleasedPayload>(MONEY_RELEASED, 'money_released', rules.moneyReleased);
    this.on<WithdrawalResolvedPayload>(
      WITHDRAWAL_RESOLVED,
      'withdrawal_resolved',
      rules.withdrawalResolved,
    );
  }

  private on<P>(eventType: string, name: string, rule: (payload: P) => NotificationDraft[]): void {
    this.bus.subscribe<P>(eventType, `notifications.${name}`, async (event, tx) => {
      await this.notifications.record(tx, event.id, rule(event.payload));
    });
  }
}
