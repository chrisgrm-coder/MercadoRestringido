# Post-sale messaging test cases (`TC-MSG`)

Conventions: [`../README.md`](../README.md#conventions). `messaging.int` is
`apps/api/test/messaging.int.test.ts`; `contact` is
`apps/api/src/shared/moderation/contact-info.test.ts`. The buyer and the seller of a pack write
to each other once it is paid (the pack is the conversation). Contact details are masked with
`***` instead of refused, and each message reaches the other side in the bell and by e-mail
(v0.5).

## Masking

### TC-MSG-001 · Contact details are hidden, not refused

- **Module:** `maskContactInfo` (`shared/moderation/contact-info.ts`)
- **Objective:** Phones, e-mails and social networks never reach the other side.
- **Preconditions:** none.
- **Test data:** "Llámame al 300 123 4567 o escribe a ana@correo.com por WhatsApp".
- **Steps:** 1) Mask it.
- **Expected:** "Llámame al \*\*\* o escribe a \*\*\* por \*\*\*", `masked: true`.
- **Priority / type:** P1 · positive · unit
- **Automated by:** `contact` › `maskContactInfo` › `hides every contact detail and says so`

### TC-MSG-002 · Prices and plain text are left alone

- **Module:** `maskContactInfo`
- **Objective:** Masking does not damage ordinary messages.
- **Preconditions:** none.
- **Test data:** "Te lo envío mañana, pagaste $ 1.299.900 por 2 unidades".
- **Steps:** 1) Mask it.
- **Expected:** the same text, `masked: false`.
- **Priority / type:** P2 · negative · unit
- **Automated by:** `contact` › `maskContactInfo` › `leaves prices and plain text alone`

## Messages API

### TC-MSG-003 · Buyer and seller talk; reading marks as read

- **Module:** `GET /api/v1/packs/:id/messages`, `POST /api/v1/packs/:id/messages`
- **Objective:** Both sides see the conversation in order; the sender learns it was read.
- **Preconditions:** a paid pack of "Silla ergonómica".
- **Test data:** one message from each side.
- **Steps:** 1) The buyer writes, then the seller. 2) The seller reads. 3) The buyer reads. 4)
  The seller reads again.
- **Expected:** 201 each with `mine: true`; the seller sees both oldest first (`mine` false,
  true); the buyer's message has `readAt` after the seller read; the seller's, after the buyer
  read.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `messaging.int` › `post-sale messages` ›
  `lets the buyer and the seller talk, and tells them when they are read`

### TC-MSG-004 · A message with a phone is sent masked

- **Module:** `ConversationService.send`
- **Objective:** The API masks before storing.
- **Preconditions:** a paid pack.
- **Test data:** "Llámame al 300 123 4567 cuando llegues".
- **Steps:** 1) Send it.
- **Expected:** "Llámame al \*\*\* cuando llegues", `masked: true`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `messaging.int` › `post-sale messages` ›
  `masks contact details instead of refusing the message`

### TC-MSG-005 · The other side hears of it in the bell and by e-mail

- **Module:** messaging `MessageNotifier`, notifications (on `messaging.message_sent`)
- **Objective:** A message is not missed when the other side is not on the page.
- **Preconditions:** a paid pack.
- **Test data:** "¿Viene con factura?" from the buyer.
- **Steps:** 1) Send it. 2) Wait for the seller's notification and e-mail.
- **Expected:** `message_received` with the title, `count` 1, `from: 'buyer'`, link
  `/account/sales/<orderId>#messages`; e-mail "Tienes un mensaje sobre…" quoting the text.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `messaging.int` › `post-sale messages` ›
  `notifies the other side in the bell and by e-mail`

### TC-MSG-006 · Only the two of them, and only once paid

- **Module:** `MessagesController`, `ConversationService`
- **Objective:** Conversations are private and open with the payment.
- **Preconditions:** a paid pack; an unpaid one.
- **Test data:** a stranger, a guest, an unverified user, a blank text, a bad and an unknown id.
- **Steps:** 1) Each one reads or writes.
- **Expected:** stranger 404 `pack_not_found` (read and write); guest 401; `not-a-uuid` and an
  unknown id 404; blank text 422; unverified 403; writing on the unpaid pack 409
  `pack_not_paid`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `messaging.int` › `post-sale messages` ›
  `keeps the conversation between the two of them, once paid`

## Storefront

### TC-MSG-007 · Chatting from the purchase and the sale pages

- **Module:** web `OrderMessages`, `PackMessages`
- **Objective:** Messages arrive without reloading and show when they were read.
- **Preconditions:** a paid purchase from the demo seller, both signed in in two browsers.
- **Test data:** "Hola, ¿me la envías hoy? Mi cel es 300 555 0101", then an answer.
- **Steps:** 1) The buyer writes from **Mis compras** › the purchase. 2) Watch the seller's sale
  page. 3) The seller answers.
- **Expected:** the seller's page shows the message by itself, with the phone as \*\*\* and the
  note "Ocultamos datos de contacto…"; the bell goes up; the answer appears on the buyer's page
  and their message shows "Leído".
- **Priority / type:** P2 · positive · E2E
- **Automated by:** `journey.spec.ts` ›
  `a sale goes from the payment to the seller’s bank account`
