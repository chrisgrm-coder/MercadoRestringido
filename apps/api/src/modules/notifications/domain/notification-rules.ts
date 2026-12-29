import type { CurrencyCodeDto, MoneyDto, NotificationContent } from '@mr/contracts';

/** A notification to write: who gets it, what it says (as data) and where it leads. */
export type NotificationDraft = NotificationContent & { userId: string; link: string };

interface Money {
  amount: string;
  currency: string;
}

/** Event payloads carry currency as a plain string; the contract wants the code. */
export const money = ({ amount, currency }: Money): MoneyDto => ({
  amount,
  currency: currency as CurrencyCodeDto,
});

const purchaseLink = (orderId: string) => `/account/purchases/${orderId}`;
const saleLink = (orderId: string) => `/account/sales/${orderId}`;
const WALLET = '/account/wallet';

/** An order of a purchase, as ordering announces it (paid, cancelled or refunded). */
export interface OrderFacts {
  orderId: string;
  buyerId: string;
  sellerId: string;
  title: string;
  quantity: number;
  total: Money;
}

export function salePaid(order: OrderFacts): NotificationDraft[] {
  return [
    {
      userId: order.sellerId,
      type: 'sale_new',
      params: { title: order.title, quantity: order.quantity, total: money(order.total) },
      link: saleLink(order.orderId),
    },
  ];
}

export function purchasePaid(purchase: {
  buyerId: string;
  total: Money;
  items: { orderId: string; title: string }[];
}): NotificationDraft[] {
  const [first] = purchase.items;
  if (!first) return [];
  const single = purchase.items.length === 1;
  return [
    {
      userId: purchase.buyerId,
      type: 'purchase_paid',
      params: { title: first.title, count: purchase.items.length, total: money(purchase.total) },
      link: single ? purchaseLink(first.orderId) : '/account/purchases',
    },
  ];
}

/** Only pending payments are settled by an event; a rejection there is news to the buyer. */
export function paymentSettled(payment: {
  payerId: string;
  status: 'approved' | 'rejected';
}): NotificationDraft[] {
  if (payment.status !== 'rejected') return []; // the purchase_paid notification says it
  return [
    { userId: payment.payerId, type: 'payment_rejected', params: {}, link: '/account/purchases' },
  ];
}

/** The buyer hears when the package leaves and when it arrives; the steps between are quiet. */
export function packageMoved(shipment: {
  buyerId: string;
  step: string;
  estimatedDelivery: string;
  items: { orderId: string; title: string }[];
}): NotificationDraft[] {
  const [first] = shipment.items;
  if (!first) return [];
  const base = {
    userId: shipment.buyerId,
    link: purchaseLink(first.orderId),
  };
  const what = { title: first.title, count: shipment.items.length };
  if (shipment.step === 'picked_up') {
    return [
      {
        ...base,
        type: 'package_shipped',
        params: { ...what, estimatedDelivery: shipment.estimatedDelivery },
      },
    ];
  }
  if (shipment.step === 'delivered') return [{ ...base, type: 'package_delivered', params: what }];
  return [];
}

/** Whoever did not cancel hears about it; a cancellation by nobody (system) reaches both. */
export function orderCancelled(
  order: OrderFacts & { cancelledBy: 'buyer' | 'seller' | 'system' },
): NotificationDraft[] {
  const drafts: NotificationDraft[] = [];
  if (order.cancelledBy !== 'seller') {
    drafts.push({
      userId: order.sellerId,
      type: 'sale_cancelled',
      params: { title: order.title, quantity: order.quantity, by: order.cancelledBy },
      link: saleLink(order.orderId),
    });
  }
  if (order.cancelledBy !== 'buyer') {
    drafts.push({
      userId: order.buyerId,
      type: 'purchase_cancelled',
      params: { title: order.title, by: order.cancelledBy },
      link: purchaseLink(order.orderId),
    });
  }
  return drafts;
}

export function orderRefunded(order: OrderFacts): NotificationDraft[] {
  return [
    {
      userId: order.buyerId,
      type: 'order_refunded',
      params: { title: order.title, amount: money(order.total) },
      link: purchaseLink(order.orderId),
    },
  ];
}

export function questionAsked(question: {
  sellerId: string;
  listingTitle: string;
}): NotificationDraft[] {
  return [
    {
      userId: question.sellerId,
      type: 'question_asked',
      params: { listingTitle: question.listingTitle },
      link: '/account/questions',
    },
  ];
}

export function questionAnswered(question: {
  askerId: string;
  listingId: string;
  listingTitle: string;
}): NotificationDraft[] {
  return [
    {
      userId: question.askerId,
      type: 'question_answered',
      params: { listingTitle: question.listingTitle },
      link: `/listing/${question.listingId}#questions`,
    },
  ];
}

export function moneyReleased(release: {
  sellerId: string;
  description: string;
  amount: Money;
}): NotificationDraft[] {
  return [
    {
      userId: release.sellerId,
      type: 'money_released',
      params: { title: release.description, amount: money(release.amount) },
      link: WALLET,
    },
  ];
}

export function withdrawalResolved(withdrawal: {
  sellerId: string;
  status: 'paid' | 'rejected';
  amount: Money;
  bank: string;
  lastFour: string;
}): NotificationDraft[] {
  return [
    {
      userId: withdrawal.sellerId,
      type: withdrawal.status === 'paid' ? 'withdrawal_paid' : 'withdrawal_rejected',
      params: {
        amount: money(withdrawal.amount),
        bank: withdrawal.bank,
        lastFour: withdrawal.lastFour,
      },
      link: WALLET,
    },
  ];
}

/** The other side of the pack hears of each message, linking to the conversation. */
export function messageSent(message: {
  recipientId: string;
  from: 'buyer' | 'seller';
  title: string;
  count: number;
  orderId: string;
}): NotificationDraft[] {
  const page = message.from === 'buyer' ? saleLink : purchaseLink;
  return [
    {
      userId: message.recipientId,
      type: 'message_received',
      params: { title: message.title, count: message.count, from: message.from },
      link: `${page(message.orderId)}#messages`,
    },
  ];
}
