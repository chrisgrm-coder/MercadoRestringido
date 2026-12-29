# Notifications test cases (`TC-NOT`)

Conventions: [`../README.md`](../README.md#conventions). `notifications.int` is
`apps/api/test/notifications.int.test.ts`; `rules` is
`apps/api/src/modules/notifications/domain/notification-rules.test.ts`; `text` is
`apps/web/src/lib/notifications.test.ts`. The `notifications` module listens to the other
modules' events and writes one row per event and user (type, params and link); the web writes
the text from the dictionary. The bell's count is kept live with server-sent events
(`GET /api/v1/notifications/stream`), announced by `pg_notify` when the writing transaction
commits (v0.5).

## Who hears what

### TC-NOT-001 · A paid sale reaches its seller

- **Module:** notifications `salePaid` (on `ordering.order_paid`)
- **Objective:** The seller learns they sold, with a link to the sale.
- **Preconditions:** none.
- **Test data:** an order of 2 × "Funda antigolpes", total COP 59,900.
- **Steps:** 1) Apply the rule.
- **Expected:** one `sale_new` for the seller with title, quantity and total, linking to
  `/account/sales/<orderId>`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `rules` › `notification rules` › `tells the seller about a sale and links to it`

### TC-NOT-002 · A confirmed purchase links to its detail, or to the list when there are several

- **Module:** notifications `purchasePaid` (on `ordering.purchase_paid`)
- **Objective:** The buyer opens the right page from the bell.
- **Preconditions:** none.
- **Test data:** a purchase of 2 products, then of 1.
- **Steps:** 1) Apply the rule to each.
- **Expected:** with 2: `count: 2`, the first title, link `/account/purchases`; with 1: link
  `/account/purchases/<orderId>`.
- **Priority / type:** P3 · positive · unit
- **Automated by:** `rules` › `notification rules` ›
  `links a purchase of several products to the list of purchases`

### TC-NOT-003 · The package is announced when it leaves and when it arrives

- **Module:** notifications `packageMoved` (on `shipping.shipment_updated`)
- **Objective:** The buyer is not flooded with every tracking step.
- **Preconditions:** none.
- **Test data:** the steps `label_printed`, `in_transit`, `picked_up`, `delivered`.
- **Steps:** 1) Apply the rule to each step.
- **Expected:** nothing for `label_printed` and `in_transit`; `package_shipped` with the delivery
  estimate for `picked_up`; `package_delivered` for `delivered`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `rules` › `notification rules` ›
  `notifies the buyer when the package leaves and arrives, not in between`

### TC-NOT-004 · A cancellation reaches the side that did not cancel

- **Module:** notifications `orderCancelled` (on `ordering.order_cancelled`)
- **Objective:** Nobody is told what they just did; a cancellation by the site reaches both.
- **Preconditions:** none.
- **Test data:** `cancelledBy` buyer, seller and system.
- **Steps:** 1) Apply the rule to each.
- **Expected:** buyer → seller `sale_cancelled`; seller → buyer `purchase_cancelled`; system →
  both.
- **Priority / type:** P1 · positive · unit
- **Automated by:** `rules` › `notification rules` ›
  `tells the other side about a cancellation, and both when the site cancels`

### TC-NOT-005 · Only a rejected pending payment is announced

- **Module:** notifications `paymentSettled` (on `payments.payment_updated`)
- **Objective:** An approval is not told twice (the confirmed purchase says it).
- **Preconditions:** none.
- **Test data:** `approved`, `rejected`.
- **Steps:** 1) Apply the rule to each.
- **Expected:** nothing for `approved`; `payment_rejected` for the payer when `rejected`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `rules` › `notification rules` › `only notifies a rejected pending payment`

### TC-NOT-006 · The seller hears how a withdrawal ended

- **Module:** notifications `withdrawalResolved` (on `wallet.withdrawal_resolved`)
- **Objective:** Paid and rejected withdrawals reach the seller, linking to Mi dinero.
- **Preconditions:** none.
- **Test data:** `paid`, `rejected` to "Banco Sabana" ending in 1234.
- **Steps:** 1) Apply the rule to each.
- **Expected:** `withdrawal_paid` linking to `/account/wallet`; `withdrawal_rejected`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `rules` › `notification rules` › `tells the seller how a withdrawal ended`

Released money (`money_released`, with an e-mail) is checked end to end by
[TC-WAL-016](wallet.md#tc-wal-016--available-3-days-after-the-delivery).

## Notifications API

### TC-NOT-007 · A paid sale shows in both bells

- **Module:** notifications `NotificationSubscriber`, `GET /api/v1/notifications`
- **Objective:** Events from ordering become notifications for each side.
- **Preconditions:** a new seller and buyer; a listing "Lámpara de escritorio" at COP 80,000.
- **Test data:** Buy now and pay with `APRO`.
- **Steps:** 1) Wait for the seller's notifications. 2) Wait for the buyer's.
- **Expected:** seller: `unread` 1, `sale_new` with the title and quantity 1, link
  `/account/sales/<orderId>`, `readAt` null; buyer: `purchase_paid` with `count` 1, link
  `/account/purchases/<orderId>`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `notifications.int` › `notifications` ›
  `tells the seller and the buyer about a paid sale`

### TC-NOT-008 · A buyer's cancellation reaches the seller; the refund reaches the buyer

- **Module:** notifications (on `ordering.order_cancelled`, `ordering.order_refunded`)
- **Objective:** The seller is told not to ship; the buyer, that the money is back.
- **Preconditions:** a paid sale as in TC-NOT-007.
- **Test data:** the buyer cancels with `changed_mind`.
- **Steps:** 1) Cancel. 2) Read both bells.
- **Expected:** 200; seller's newest is `sale_cancelled` `by: 'buyer'`; buyer's newest is
  `order_refunded` in COP, and no `purchase_cancelled`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `notifications.int` › `notifications` ›
  `tells the seller when the buyer cancels, and the buyer when the money is back`

### TC-NOT-009 · Marking read: only one's own, one by one or all

- **Module:** `POST /api/v1/notifications/read`, `POST /api/v1/notifications/read-all`,
  `GET /api/v1/notifications/unread`
- **Objective:** Opening a notification lowers the count; nobody touches another person's.
- **Preconditions:** a paid sale as in TC-NOT-007.
- **Test data:** the seller's notification id.
- **Steps:** 1) The buyer marks the seller's notification. 2) The seller marks it. 3) The buyer
  marks all. 4) Read the buyer's count.
- **Expected:** 1) the seller's stays unread; 2) `{ unread: 0 }` and `readAt` set; 3) and 4)
  `{ unread: 0 }`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `notifications.int` › `notifications` ›
  `marks notifications as read, only the user’s own`

### TC-NOT-010 · One per event, newest first by pages, announced at once

- **Module:** `NotificationService.record`, `NotificationStream`, `GET /api/v1/notifications`
- **Objective:** A redelivered event writes nothing new; pages are stable; open pages hear each
  change when it is committed.
- **Preconditions:** a new user listening to `NotificationStream.changesOf`.
- **Test data:** "Primera" (written twice with the same event id), "Segunda", "Tercera".
- **Steps:** 1) Write them. 2) Read `?limit=2`. 3) Read the next page with `nextCursor`.
- **Expected:** the stream emits after the first write; `unread` 3; page 1 "Tercera", "Segunda";
  page 2 "Primera" and `nextCursor` null.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `notifications.int` › `notifications` ›
  `writes one notification per event, pages newest first, and announces each change`

### TC-NOT-011 · Notifications need a session

- **Module:** `GET /api/v1/notifications`, `GET /api/v1/notifications/stream`
- **Objective:** Notifications are private.
- **Preconditions:** no session.
- **Test data:** none.
- **Steps:** 1) Call both without a cookie.
- **Expected:** 401 each.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `notifications.int` › `notifications` › `needs a session`

## Storefront

### TC-NOT-012 · The text of a sale, in Colombian pesos

- **Module:** web `notificationText` (`src/lib/notifications.ts`)
- **Objective:** The bell writes each type from the dictionary.
- **Preconditions:** none.
- **Test data:** `sale_new`, 2 × "Lámpara", COP 160,000.
- **Steps:** 1) Write the text.
- **Expected:** "¡Vendiste!" / "2 × Lámpara por $ 160.000. Prepara el paquete."
- **Priority / type:** P2 · positive · unit
- **Automated by:** `text` › `notificationText` › `writes the sale and the money in Colombian pesos`

### TC-NOT-013 · A package of several products is named by the first one

- **Module:** web `notificationText`
- **Objective:** "Funda y 2 productos más", with the delivery day in Colombia.
- **Preconditions:** none.
- **Test data:** `package_shipped` with 1, 2 and 3 lines, arriving 2026-12-31.
- **Steps:** 1) Write each text.
- **Expected:** "Funda llega el jueves, 31 de diciembre.", "Funda y 1 producto más…", "Funda y 2
  productos más…".
- **Priority / type:** P3 · positive · unit
- **Automated by:** `text` › `notificationText` ›
  `names the first product of a package and counts the rest`

### TC-NOT-014 · A cancelled sale says who cancelled

- **Module:** web `notificationText`
- **Objective:** The seller tells a buyer's cancellation from one by the site.
- **Preconditions:** none.
- **Test data:** `sale_cancelled` by buyer and by system.
- **Steps:** 1) Write each title.
- **Expected:** "No despaches: cancelaron una compra"; "Cancelamos una venta que no despachaste".
- **Priority / type:** P2 · positive · unit
- **Automated by:** `text` › `notificationText` › `says who cancelled`

### TC-NOT-015 · The bell in the browser

- **Module:** web `NotificationBell`, `/account/notifications`
- **Objective:** The count changes without reloading; opening a notification goes to its page.
- **Preconditions:** seller5 on **Mis ventas** in one browser; the demo buyer in another.
- **Test data:** the buyer buys "Rompecabezas 1000 piezas" (`…0221`).
- **Steps:** 1) Note the count. 2) The buyer pays. 3) The seller opens the bell and clicks the
  `sale_new` notification of that order. (`cancellation.spec.ts` opens one from
  **Notificaciones** too.)
- **Expected:** the count goes up by itself; the menu shows "¡Vendiste!" with the product;
  clicking goes to `/account/sales/<orderId>`.
- **Priority / type:** P2 · positive · E2E
- **Automated by:** `journey.spec.ts` ›
  `a sale goes from the payment to the seller’s bank account`

## Messages (v0.5 E)

### TC-NOT-016 · A message leads the other side to the conversation

- **Module:** notifications `messageSent` (on `messaging.message_sent`)
- **Objective:** Each side opens the message on their own page (sale or purchase).
- **Preconditions:** none.
- **Test data:** a message from the buyer, then from the seller, on order `o1`.
- **Steps:** 1) Apply the rule to each.
- **Expected:** to the seller: `message_received` `from: 'buyer'`, link
  `/account/sales/o1#messages`; to the buyer: `/account/purchases/o1#messages`.
- **Priority / type:** P2 · positive · unit
- **Automated by:** `rules` › `message notifications` ›
  `sends the other side to the conversation on their own page`

### TC-NOT-017 · The bell says who wrote and about what

- **Module:** web `notificationText`
- **Objective:** "El comprador te escribió" / "Tienes un mensaje sobre Silla."
- **Preconditions:** none.
- **Test data:** `message_received` from the buyer about "Silla".
- **Steps:** 1) Write the text.
- **Expected:** that title and body.
- **Priority / type:** P3 · positive · unit
- **Automated by:** `text` › `message notifications` › `says who wrote and about what`
