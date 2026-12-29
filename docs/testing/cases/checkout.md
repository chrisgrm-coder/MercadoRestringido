# Checkout, purchases and payments test cases (`TC-ORD`, `TC-PAY`, `TC-PSP`)

Conventions: [`../README.md`](../README.md#conventions). `purchase.int` is
`apps/api/test/purchase.int.test.ts`, `checkout.int` is `apps/api/test/checkout.int.test.ts`,
`pending.int` is `apps/api/test/pending-payments.int.test.ts` and `product.int` is
`apps/api/test/product.int.test.ts`, `cancellation.int` is
`apps/api/test/cancellation.int.test.ts` and `recovery.int` is
`apps/api/test/payment-recovery.int.test.ts`. Helpers (`apps/api/test/helpers.ts`): `buyNow` places a
"Buy now" purchase (`POST /api/v1/purchases` with `from: 'listing'`), `payPurchase` pays it
(`POST /api/v1/purchases/:id/payments` with an `Idempotency-Key`), `TEST_ADDRESS` (Bogotá, no
postal code) and `card(holder)` (card `4509 9535 6623 3704`, `11/30`, `123`). The cardholder
name decides the fake PSP outcome.

**Model since v0.4.** A purchase is what the buyer pays once; it has one pack per seller, and
each pack one order per item. Placing a purchase reserves the stock for
`CHECKOUT_RESERVATION_MINUTES` (30, simulated clock). A rejected card keeps the reservation; an
unpaid purchase expires and gives the stock back. `POST /api/v1/orders` and
`/api/v1/orders/:id/payments` no longer exist; orders are read with `GET /api/v1/orders[/:id]`.

## Buy now

### TC-ORD-001 · Quote with flat shipping

- **Module:** ordering · `GET /api/v1/checkout/quote`
- **Objective:** The checkout shows subtotal, shipping and total before buying.
- **Preconditions:** verified buyer; listing at COP 10,000.
- **Test data:** `quantity=2`.
- **Steps:** 1) Request the quote.
- **Expected:** subtotal `2000000`, shipping `990000` (COP 9,900), total `2990000` (minor units).
- **Priority / type:** P1 · positive · integration
- **Automated by:** `purchase.int` › `checkout` › `quotes the price with flat shipping`

### TC-ORD-002 · Buy: a rejected card keeps the reservation, the retry approves, both sides get email

- **Module:** ordering `PurchaseService`, payments, catalog stock, notifications (outbox → email)
- **Objective:** The purchase life cycle keeps stock consistent and records history.
- **Preconditions:** verified seller and buyer; listing with stock 3.
- **Test data:** quantity 2; holders `OTHE` then `APRO`.
- **Steps:** 1) Buy now with `newAddress`. 2) Pay with `OTHE`. 3) Pay with `APRO`. 4) Read the
  order. 5) Seller lists `?role=seller`. 6) Relay the outbox.
- **Expected:** 201 `status: 'pending_payment'`, `source: 'buy_now'`, address Bogotá/CO, order
  `pending_payment` × 2, stock 1; rejected → 200 `{ status: 'rejected', purchaseStatus:
'payment_rejected' }` and stock **still 1**; approved → `{ approved, paid }`, stock 1; the
  order is in the seller's sales; emails "Tu compra está confirmada…" to the buyer and
  "¡Vendiste!…" to the seller.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `buys: a rejected payment keeps the reservation, the retry approves, emails both sides`

### TC-ORD-003 · Same Idempotency-Key replays without charging twice

- **Module:** payments · idempotency
- **Objective:** A retried payment request returns the first outcome; a new key on a paid
  purchase is refused.
- **Preconditions:** placed purchase.
- **Test data:** holder `APRO`, one key used twice, then a new key.
- **Steps:** 1) Pay with key K. 2) Pay again with K. 3) Pay with a new key.
- **Expected:** second call 200 with the same `paymentId`; one payment row for the purchase;
  third call 409 `order_already_paid`.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `replays a payment with the same Idempotency-Key without charging twice`

### TC-ORD-004 · No overselling

- **Module:** catalog stock reservation
- **Objective:** A purchase larger than the stock is refused.
- **Preconditions:** listing with stock 1.
- **Test data:** quantity 2.
- **Steps:** 1) Buy now.
- **Expected:** 409, `code: 'out_of_stock'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` › `refuses to oversell`

### TC-ORD-005 · Buying needs a verified email

- **Module:** identity guard `@RequireVerifiedEmail()` on `POST /api/v1/purchases`
- **Objective:** Actions with consequences ask for a verified email.
- **Preconditions:** unverified user.
- **Test data:** any listing.
- **Steps:** 1) Buy now.
- **Expected:** 403, `code: 'email_not_verified'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` › `requires a verified email to place an order`

### TC-ORD-006 · Other people's purchases are invisible; no buying your own listing

- **Module:** ordering · ownership checks
- **Objective:** A stranger cannot read or pay someone else's purchase or order; a seller cannot
  buy their own listing.
- **Preconditions:** buyer's placed purchase; another verified user.
- **Test data:** holder `APRO`.
- **Steps:** 1) Stranger `GET /api/v1/orders/:id` and `GET /api/v1/purchases/:id`. 2) Stranger
  pays it. 3) Seller buys their own listing.
- **Expected:** 404 twice; 404 `purchase_not_found`; 409 `cannot_buy_own_listing`.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `purchase.int` › `checkout` ›
  `hides other people's orders and blocks buying your own listing`

### TC-ORD-007 · Paying needs an Idempotency-Key

- **Module:** ordering · `POST /api/v1/purchases/:id/payments`
- **Objective:** Payment-like endpoints refuse calls without the header.
- **Preconditions:** placed purchase.
- **Test data:** no `Idempotency-Key`.
- **Steps:** 1) Pay.
- **Expected:** 400, `code: 'idempotency_key_required'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` › `requires an Idempotency-Key header to pay`

### TC-ORD-008 · A listing with variations needs one, from that listing

- **Module:** catalog `purchasable` · `POST /api/v1/purchases`
- **Objective:** The buyer must pick a variation, and it must belong to the listing.
- **Preconditions:** "Tenis Aurora" with variations; "Morral simple" without.
- **Test data:** no `variationId`; a random `variationId` on the plain listing.
- **Steps:** 1) Buy the shoes without a variation. 2) Buy the backpack with a foreign id.
- **Expected:** 422 `variation_required`; 404 `variation_not_found`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `product.int` › `buying a variation` ›
  `asks which variation, and rejects one from another listing`

### TC-ORD-009 · Quote names the chosen variation

- **Module:** ordering · quote with `variationId`
- **Objective:** The checkout shows the variation's label, picture and stock.
- **Preconditions:** as TC-ORD-008.
- **Test data:** Negro/40, quantity 2.
- **Steps:** 1) Request the quote.
- **Expected:** 200, `variationLabel: 'Color: Negro · Talla: 40'`, `availableQuantity: 2`,
  `pictureUrl: '/negro.svg'`.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `product.int` › `buying a variation` ›
  `quotes the chosen variation with its label and picture`

### TC-ORD-010 · Variation stock is the limit

- **Module:** catalog stock per variation
- **Objective:** A variation without stock cannot be bought even if the listing has stock.
- **Preconditions:** Negro/41 has stock 0; listing total 5.
- **Test data:** quantity 1.
- **Steps:** 1) Buy Negro/41.
- **Expected:** 409 `out_of_stock`; listing stock still 5.
- **Priority / type:** P1 · boundary · integration
- **Automated by:** `product.int` › `buying a variation` ›
  `cannot take more than the variation has, even if the listing has more`

### TC-ORD-011 · Variation and listing stock move together

- **Module:** catalog stock, payments
- **Objective:** Reservation and sale update the variation and the listing at once.
- **Preconditions:** Blanco/41 stock 3, listing 5.
- **Test data:** quantity 2; holders `OTHE`, then `APRO`.
- **Steps:** 1) Buy now. 2) Pay `OTHE`. 3) Pay `APRO`.
- **Expected:** 201, order label "Color: Blanco · Talla: 41", variation 1 / listing 3; after the
  rejection still 1 / 3 (`payment_rejected`); after approval `paid`, variation
  `availableQuantity: 1, soldQuantity: 2`, listing 3.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `product.int` › `buying a variation` ›
  `moves the stock of the variation and the listing together`

## Ordering domain (unit)

| ID         | Objective                              | Test data → expected                                                             | Priority / type      | Automated by (`apps/api/src/modules/ordering/domain/order.test.ts` ›)          |
| ---------- | -------------------------------------- | -------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------ |
| TC-ORD-012 | Zone shipping below the free threshold | 2 × COP 19,900 → subtotal 39,800, shipping 9,900, total 49,700                   | P1 · positive · unit | `priceOrder` › `adds the zone shipping rate below the free-shipping threshold` |
| TC-ORD-013 | Free shipping from the threshold on    | 2 × COP 39,950 = 79,900 → shipping 0, total 79,900                               | P1 · boundary · unit | `priceOrder` › `ships for free from the threshold on`                          |
| TC-ORD-014 | **Retired** after v0.4                 | The ARS shipping rate was a leftover and was removed: the site only sells in COP | —                    | —                                                                              |
| TC-ORD-015 | Currencies without rates are refused   | USD → `RangeError`                                                               | P3 · negative · unit | `priceOrder` › `refuses currencies without shipping rates`                     |
| TC-ORD-016 | Quantity must be positive              | quantity 0 → `RangeError`                                                        | P2 · boundary · unit | `priceOrder` › `rejects non-positive quantities`                               |
| TC-ORD-017 | **Retired** in v0.4                    | Order payment rules moved to the purchase: see TC-ORD-043                        | —                    | —                                                                              |
| TC-ORD-018 | **Retired** in v0.4                    | Payment outcome → status moved to the purchase: see TC-ORD-045, TC-ORD-046       | —                    | —                                                                              |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Storefront journeys

### TC-ORD-019 · A guest finds a product, signs up at checkout and buys it (v0.1 acceptance)

- **Module:** web home, search, product page, `/login`, sign-up, `/checkout`, `/account/purchases`;
  API ordering, payments, mail
- **Objective:** The release-defining journey on the es-CO storefront works end to end.
- **Preconditions:** demo seed; API, fake PSP and web running; mail readable.
- **Test data:** random `e2e-…@example.com`, "Valentina Gómez", `correct-horse-42`; address
  Calle 93 # 11-26, Bogotá, Cundinamarca, `+57 300 123 4567`; card `4509 9535 6623 3704`,
  `11/30`, `123`, holders `OTHE` then `APRO`.
- **Steps:** 1) Open `/`, see "Lo más popular". 2) Search "funda", open "Funda antigolpes". 3) "Comprar ahora" → "Crea tu cuenta" → fill → "Crear cuenta". 4) Open the link of
  "Verifica tu cuenta". 5) Fill the address, "Continuar con el pago". 6) Pay with `OTHE`, then
  `APRO`. 7) Open `/account/purchases`. 8) Wait for the receipt email.
- **Expected:** price `$ 24.900`, seller `TECH_CORNER`; after sign-up `/checkout?listing=…` with
  the verify step; after the link "¿Dónde quieres recibir tu compra?"; `OTHE` shows a message
  containing "rechazado"; `APRO` goes to `/account/purchases/<id>?paid=1` with "Tu compra está
  confirmada" and status "Pagada"; the purchases list shows "Funda antigolpes"; email "Tu compra
  está confirmada" arrives.
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/purchase.spec.ts` ›
  `a guest finds a product, signs up at checkout and buys it`
- **Note:** timed out in parallel local runs against `pnpm dev` (known issue KI-001, see
  [`../ci.md`](../ci.md#flaky-e2e-ki-001)).

### TC-ORD-038 · A guest buys a two-seller cart: rejected, then pending and approved (v0.4 acceptance)

- **Module:** web cart, added-to-cart panel, `/checkout?from=cart`, installments, pending
  payment screen; API cart, purchases, payments, signed webhook; fake PSP
- **Objective:** The v0.4 journey: a multi-seller cart paid with one card, after a rejection
  and a pending payment that the PSP approves on its own.
- **Preconditions:** demo seed; stack running with the fake PSP's default
  `FAKE_PSP_PENDING_SECONDS` (15); mail readable.
- **Test data:** "Funda antigolpes" (`…0006`, TECH_CORNER) and "Juego de sartenes" (`…0015`,
  CASA_VIVA), both Premium; random `e2e-cart-…@example.com`, "Andrés Rincón"; Carrera 43A
  # 1-50, Medellín, Antioquia; holders `OTHE`, then `CONT` with 3 installments.
- **Steps:** 1) As a guest add both (closing the panel with "Seguir comprando"). 2) Open the
  cart, check out, sign up, verify the e-mail. 3) Fill the address. 4) Pay `OTHE`. 5) Choose 3
  cuotas, pay `CONT`. 6) Wait. 7) Open `/cart`. 8) Wait for the receipt.
- **Expected:** cart count 2, 2 packages; after sign-up `/checkout?from=cart` with the verify
  step, then 2 packs and total `$ 184.700` (same as the cart); "Guardamos tus productos…";
  options "1 pago de $ 184.700" and "3 cuotas sin interés de $ 61.567"; `OTHE` → "rechazado";
  `CONT` → waiting screen, then `/account/purchases?paid=1` within 60 s with the confirmation and
  both orders; the cart is empty and has no count; email "Tu compra está confirmada".
- **Priority / type:** P1 · positive · e2e
- **Automated by:** `e2e/tests/cart.spec.ts` ›
  `a guest buys a two-seller cart, rejected first, then pending and approved`

## Cart checkout and reservations

### TC-ORD-029 · The cart is bought with one payment, one pack per seller

- **Module:** ordering `PurchaseService.place` (`from: 'cart'`), payments, mail
- **Objective:** Every available item is bought at once; shipping is per seller and split across
  the seller's orders; what was bought leaves the cart.
- **Preconditions:** seller A: mug 20,000 (stock 5) and pen 10,000; seller B: lamp 90,000
  (stock 2) and a listing paused after being added.
- **Test data:** cart 2 × mug, pen, lamp, the paused item; holder `APRO`.
- **Steps:** 1) Check out the cart. 2) Pay. 3) Read the purchase and the cart. 4) Relay the
  outbox.
- **Expected:** 201 `pending_payment`, `source: 'cart'`; pack A subtotal 50,000, shipping 9,900
  split 7,920 / 1,980; pack B free shipping, only the lamp; total 149,900 = sum of the orders;
  mug stock 3, lamp 1, `expiresAt` 30 min after `createdAt`; paid → every order `paid`, mug
  `soldQuantity` 2; the cart keeps only the paused item; one receipt "Tu compra está
  confirmada: 3 productos" with "149.900", one "¡Vendiste!" per order.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `checkout.int` › `checking out the cart` ›
  `buys every available item with one payment, one pack per seller`

### TC-ORD-030 · A cart with short stock must be reviewed; an empty cart is refused

- **Module:** ordering `PurchaseService.place`
- **Objective:** The buyer never pays for fewer units than they saw.
- **Preconditions:** verified buyer.
- **Test data:** empty cart; then 3 units of a listing whose stock drops to 1.
- **Steps:** 1) Check out the empty cart. 2) Check out after the stock drops.
- **Expected:** 409 `cart_empty`; 409 `cart_needs_review`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `checkout.int` › `checking out the cart` ›
  `asks to review a cart with short stock, and refuses an empty one`

### TC-ORD-031 · Checking out the cart again replaces the unpaid purchase

- **Module:** ordering `PurchaseService.place`
- **Objective:** Going back and checking out again never reserves twice.
- **Preconditions:** cart with 2 units of a listing with stock 4.
- **Test data:** two checkouts; holder `APRO`.
- **Steps:** 1) Check out twice. 2) Pay the first. 3) Pay the second.
- **Expected:** stock 2 after both; the first purchase `expired` and 409 `checkout_expired`; the
  second `paid`.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `checkout.int` › `checking out the cart` ›
  `replaces an unpaid cart checkout instead of reserving twice`

### TC-ORD-032 · Unpaid purchases expire and give the stock back, once

- **Module:** ordering `PurchaseExpiryService.expireDue`
- **Objective:** A reservation lasts until its deadline, even after a rejected card.
- **Preconditions:** Buy now 2 of a listing with stock 3; paid with `OTHE`.
- **Test data:** deadline in 1 min, then in the past (the test moves `expiresAt`, never the
  shared clock).
- **Steps:** 1) Sweep before the deadline. 2) Sweep after it. 3) Pay `APRO`. 4) Sweep again.
- **Expected:** stock 1, then 3; order `cancelled` with history note "Reservation expired"; 409
  `checkout_expired`; stock still 3.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `checkout.int` › `stock reservation` ›
  `gives the stock back when nobody pays in time, even after a rejection`

### TC-ORD-033 · Paying after the deadline expires it on the spot

- **Module:** ordering `PurchaseService.pay` (lazy expiry)
- **Objective:** A late payment never charges, even before the sweep runs.
- **Preconditions:** Buy now the last unit; deadline in the past.
- **Test data:** holder `APRO`.
- **Steps:** 1) Pay.
- **Expected:** `checkout_expired`; stock 1 again; no payment row.
- **Priority / type:** P1 · boundary · integration
- **Automated by:** `checkout.int` › `stock reservation` ›
  `expires on the spot when someone pays after the deadline, before the sweep`

### TC-ORD-034 · A charge in flight is not expired

- **Module:** ordering `PurchaseExpiryService`, `charging_since` (database time)
- **Objective:** The sweep never frees stock under a charge that may still succeed.
- **Preconditions:** a purchase with `charging_since` = now and a past deadline.
- **Test data:** holder `APRO`.
- **Steps:** 1) Sweep. 2) Pay.
- **Expected:** still `pending_payment`; 409 `payment_in_progress`; stock still reserved.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `checkout.int` › `stock reservation` ›
  `leaves a purchase alone while its charge is in flight`

### TC-ORD-035 · Two buyers race for the last unit

- **Module:** catalog stock reservation (row locks)
- **Objective:** The last unit is sold once.
- **Preconditions:** listing with stock 1; two verified buyers.
- **Test data:** two Buy now in parallel.
- **Steps:** 1) Send both.
- **Expected:** one 201 and one 409 `out_of_stock`; stock 0.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `checkout.int` › `concurrency` › `sells the last unit once when two buyers race for it`

### TC-ORD-036 · Never two charges of one purchase at once

- **Module:** ordering `PurchaseService.pay` (charge lock)
- **Objective:** Parallel payments with different keys charge once.
- **Preconditions:** a placed purchase.
- **Test data:** 4 payments in parallel, holder `APRO`, 4 keys.
- **Steps:** 1) Send all.
- **Expected:** one 200; the rest 409 `payment_in_progress` or `order_already_paid`; one
  approved payment.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `checkout.int` › `concurrency` › `never runs two charges of one purchase at once`

### TC-ORD-037 · Carts that share listings check out without deadlocks

- **Module:** ordering `PurchaseService.place` (fixed lock order)
- **Objective:** Two checkouts locking the same listings in opposite order both succeed.
- **Preconditions:** listings X and Y with stock 10.
- **Test data:** cart 1 = X, Y; cart 2 = Y, X; checked out in parallel.
- **Steps:** 1) Send both.
- **Expected:** 201 and 201; stock 8 and 8.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `checkout.int` › `concurrency` ›
  `checks out two carts that share listings without deadlocking`

## Purchase domain (unit)

| ID         | Objective                                              | Test data → expected                                                                             | Priority / type        | Automated by (`apps/api/src/modules/ordering/domain/purchase.test.ts` ›)                                   |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| TC-ORD-039 | One pack per seller, in order of appearance            | B 20,000, A 50,000, B 2 × 15,000 → packs `[B, A]`, 9,900 each; total 119,800                     | P1 · positive · unit   | `planPurchase` › `makes one pack per seller in the order they first appear, shipping per pack`             |
| TC-ORD-040 | Pack shipping split by subtotal, whole pesos, exact    | 3 × 10,000 → 3,300 each; 10,000 + 20,000 → 3,300 / 6,600; each order total = subtotal + shipping | P1 · regression · unit | `planPurchase` › `splits a pack shipping across its orders by subtotal, in whole pesos, adding up exactly` |
| TC-ORD-041 | Free shipping for the whole pack from the threshold    | 40,000 + 39,900 → pack and orders ship free                                                      | P1 · boundary · unit   | `planPurchase` › `gives free shipping to a pack from the threshold, so its orders ship free too`           |
| TC-ORD-042 | Empty purchases and bad quantities                     | `[]` or quantity 0 → `RangeError`                                                                | P2 · negative · unit   | `planPurchase` › `refuses empty purchases and bad quantities`                                              |
| TC-ORD-043 | A purchase can be paid while pending or after a reject | `pending_payment`, `payment_rejected` → true; `paid`, `expired` → false                          | P1 · positive · unit   | `purchase rules` › `can be paid while pending or after a rejection only`                                   |
| TC-ORD-044 | The charge lock times out                              | `null` → false; start + lock − 1 ms → true; start + lock → false                                 | P1 · boundary · unit   | `purchase rules` › `treats a charge as in flight for a limited time only`                                  |
| TC-ORD-045 | Expired purchase → cancelled orders                    | `expired` → `cancelled`; `paid` → `paid`                                                         | P1 · positive · unit   | `purchase rules` › `cancels the orders of an expired purchase`                                             |
| TC-ORD-046 | Purchase status → order status                         | `payment_pending` → `pending_payment`; `expired` → `cancelled`; `paid` → `paid`                  | P1 · positive · unit   | `orderStatusFor` › `keeps orders waiting while the PSP decides, and cancels them on expiry`                |
| TC-ORD-047 | Split by weight keeps whole pesos                      | 9,900 in 7 equal parts → whole pesos, sum 9,900, first 1,415, last 1,414                         | P1 · regression · unit | `splitByWeight` › `keeps whole pesos and hands the remainder to the first parts`                           |
| TC-ORD-048 | Split with zero weights or zero amount                 | 100 over `[0, 0]` → 50 / 50; 0 → 0                                                               | P3 · boundary · unit   | `splitByWeight` › `splits evenly when every weight is zero and returns zeros for zero`                     |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Checkout page helpers (web unit)

| ID         | Objective                    | Test data → expected                                                              | Priority / type      | Automated by (`apps/web/src/lib/checkout.test.ts` ›)                              |
| ---------- | ---------------------------- | --------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------- |
| TC-ORD-049 | "Comprar ahora" link         | `l1`, 2 → `/checkout?listing=l1&qty=2`; with `v1` → `…&variation=v1`              | P2 · positive · unit | `checkoutHref` › `links to the checkout of a listing and its variation`           |
| TC-ORD-050 | Where a paid purchase lands  | one order → `/account/purchases/o1?paid=1`; several → `/account/purchases?paid=1` | P2 · positive · unit | `paid purchases` › `lands on the only order, or on "Mis compras" with several`    |
| TC-ORD-051 | Summary of a placed purchase | 2 + 1 units → `itemCount` 3; seller named only when asked                         | P3 · positive · unit | `paid purchases` › `summarises a placed purchase, naming sellers only when asked` |

## Pending payments, webhooks and installments (`TC-PAY`)

`pending.int` runs an in-process fake PSP that never resolves on its own
(`pendingResolveMs: null`); the test resolves a payment with
`POST /v1/sandbox/payments/:id/resolve` and signs the webhook itself, like the PSP does
(`x-signature: ts=…,v1=<HMAC-SHA256>` with `x-request-id`, Mercado Pago style).

### TC-PAY-001 · A pending payment keeps the stock and blocks other attempts

- **Module:** ordering `PurchaseService.pay`, payments
- **Objective:** `CONT` leaves the purchase waiting for the PSP, with nothing released and no
  second charge.
- **Preconditions:** a purchase of 1 unit from a listing with stock 3, paid with `CONT`.
- **Test data:** holder `APRO`, new key.
- **Steps:** 1) Read the purchase and the stock. 2) Pay again.
- **Expected:** stock 2; purchase `payment_pending`, order `pending_payment`; 409
  `payment_in_progress`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `pending.int` › `pending payments (CONT)` ›
  `keeps the stock reserved and blocks other attempts until the PSP decides`

### TC-PAY-002 · The signed webhook approves it, once

- **Module:** payments `POST /api/v1/payments/webhooks/fake-psp`, `payments.payment_updated` →
  ordering
- **Objective:** An approval notified by webhook completes the sale exactly once.
- **Preconditions:** as TC-PAY-001; the PSP resolves the payment as approved.
- **Test data:** the same webhook twice; then the original Idempotency-Key.
- **Steps:** 1) Send the webhook. 2) Send it again. 3) Replay the payment request.
- **Expected:** 200 and the purchase `paid`; again 200 with the order `paid`, stock 2,
  `soldQuantity` 1, one `ordering.purchase_paid` event; confirmation email; the replay answers
  `{ status: 'approved', purchaseStatus: 'paid' }`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `pending.int` › `pending payments (CONT)` ›
  `is approved by the signed webhook: orders paid, emails sent, once`

### TC-PAY-003 · Rejected later: the buyer retries with another card

- **Module:** payments webhook, ordering
- **Objective:** A late rejection keeps the reservation and allows a new payment.
- **Preconditions:** as TC-PAY-001; the PSP resolves it as rejected.
- **Test data:** webhook; then holder `APRO`.
- **Steps:** 1) Send the webhook. 2) Pay again.
- **Expected:** `payment_rejected` with stock still 2; `paid`.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `pending.int` › `pending payments (CONT)` ›
  `when rejected later, lets the buyer retry with another card`

### TC-PAY-004 · A pending purchase does not expire

- **Module:** ordering `PurchaseExpiryService`
- **Objective:** The deadline waits for the PSP's answer.
- **Preconditions:** as TC-PAY-001; deadline 1 min in the past.
- **Test data:** then an approval and its webhook.
- **Steps:** 1) Sweep. 2) Approve and notify.
- **Expected:** still `payment_pending`, stock 2; then `paid`.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `pending.int` › `pending payments (CONT)` ›
  `does not expire while pending, even past the deadline`

### TC-PAY-005 · A late rejection past the deadline expires it

- **Module:** ordering `PurchaseExpiryService`
- **Objective:** Once the PSP says no after the deadline, the stock goes back.
- **Preconditions:** as TC-PAY-001; deadline in the past; rejected by webhook.
- **Test data:** none.
- **Steps:** 1) Sweep.
- **Expected:** `expired`; stock 3.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `pending.int` › `pending payments (CONT)` ›
  `expires once a late rejection leaves it unpaid past the deadline`

### TC-PAY-006 · A webhook while the PSP still says pending changes nothing

- **Module:** payments `PaymentWebhookService` (reads the payment back from the PSP)
- **Objective:** The webhook body is never trusted: the API asks the PSP for the status.
- **Preconditions:** as TC-PAY-001, not resolved.
- **Test data:** a valid webhook.
- **Steps:** 1) Send it.
- **Expected:** 200; still `payment_pending`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `pending.int` › `pending payments (CONT)` › `ignores a webhook while the PSP still says pending`

### TC-PAY-007 · Wrong, stale or missing signatures are refused

- **Module:** payments webhook signature check (`FAKE_PSP_WEBHOOK_SECRET`)
- **Objective:** Nobody but the PSP can settle a payment.
- **Preconditions:** a pending payment approved at the PSP.
- **Test data:** a wrong secret; a timestamp 10 min old; no signature.
- **Steps:** 1) Send each.
- **Expected:** 401 `invalid_webhook_signature`; 401; 401; the payment stays `pending`.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `pending.int` › `the webhook endpoint` ›
  `refuses a wrong secret, a stale signature and a missing one`

### TC-PAY-008 · Unknown payments answer 404 so the PSP retries

- **Module:** payments webhook
- **Objective:** A notification that arrives before the payment row exists is retried later.
- **Preconditions:** none.
- **Test data:** a signed webhook for `fpsp_<random>`.
- **Steps:** 1) Send it.
- **Expected:** 404.
- **Priority / type:** P2 · negative · integration
- **Automated by:** `pending.int` › `the webhook endpoint` ›
  `answers 404 for an unknown payment, so the PSP retries later`

### TC-PAY-009 · Other notification types are acknowledged

- **Module:** payments webhook
- **Objective:** Notifications the site does not use do not make the PSP retry.
- **Preconditions:** none.
- **Test data:** `{ type: 'merchant_order' }`, unsigned.
- **Steps:** 1) Send it.
- **Expected:** 200, nothing changes.
- **Priority / type:** P3 · positive · integration
- **Automated by:** `pending.int` › `the webhook endpoint` ›
  `acknowledges other notification types without doing anything`

### TC-PAY-010 · Interest-free installments only when every item is Premium

- **Module:** ordering `installmentOptions`, payments, fake PSP
- **Objective:** The site pays the installments' interest only for Premium listings.
- **Preconditions:** a Premium and a Classic listing at COP 300,000.
- **Test data:** Buy now each; Classic with 3 installments; Premium with 6.
- **Steps:** 1) Read the options of both. 2) Pay Classic in 3. 3) Pay Premium in 6.
- **Expected:** Premium `[1, 3, 6]`, 6 × 50,000; Classic `[1]`; 422
  `installments_not_available` and still `pending_payment`; `paid`, payment and PSP record
  `installments: 6`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `pending.int` › `installments` ›
  `offers interest-free installments only when every item is Premium`

| ID         | Objective                                     | Test data → expected                               | Priority / type      | Automated by (`purchase.test.ts` › `installmentOptions` ›)                  |
| ---------- | --------------------------------------------- | -------------------------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| TC-PAY-011 | Always a single payment                       | 50,000, max 1 → `[1 × 50,000]`                     | P1 · positive · unit | `always offers a single payment`                                            |
| TC-PAY-012 | Counts up to the maximum, rounded up to pesos | 100,001, max 6 → counts 1, 3, 6; 33,334 and 16,667 | P1 · boundary · unit | `offers interest-free counts up to the maximum, rounding up to whole pesos` |

## Not automated

### TC-ORD-020 · A pending payment (`CONT`) keeps the order waiting

- **Automated by:** now automated: see TC-PAY-001 (kept for the ID; the expected result is
  `purchaseStatus: 'payment_pending'` since v0.4).

### TC-ORD-021 · An Idempotency-Key cannot be reused for another purchase

- **Module:** payments `PaymentService`
  (`apps/api/src/modules/payments/application/payment.service.ts`)
- **Objective:** A key already used by another purchase or payer is refused.
- **Preconditions:** two placed purchases of the same buyer.
- **Test data:** key K, holder `APRO`.
- **Steps:** 1) Pay purchase A with K. 2) Pay purchase B with K.
- **Expected:** 409, `code: 'idempotency_key_reused'`; purchase B stays unpaid.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `refuses an Idempotency-Key already used for another purchase`

### TC-ORD-022 · Idempotency-Key length 8–128

- **Module:** `PurchasesController.pay` (`apps/api/src/modules/ordering/http/purchases.controller.ts`)
- **Objective:** Too short or too long keys count as missing.
- **Preconditions:** placed purchase.
- **Test data:** keys of 7, 8, 128 and 129 characters.
- **Steps:** 1) Pay with each.
- **Expected:** 7 and 129 → 400 `idempotency_key_required`; 8 and 128 accepted.
- **Priority / type:** P2 · boundary · integration
- **Automated by:** Not automated.

### TC-ORD-023 · Payment provider down

- **Module:** payments `FakePspGateway` (`apps/api/src/modules/payments/infrastructure/fake-psp.gateway.ts`)
- **Objective:** An unreachable PSP answers a clear problem; retrying with the same key does not
  charge twice.
- **Preconditions:** fake PSP stopped (or `FAKE_PSP_URL` pointing nowhere).
- **Test data:** holder `APRO`, key K.
- **Steps:** 1) Pay. 2) Pay again: the PSP charges but its answer is lost. 3) Start the PSP and
  pay again, once with K and once with a new key (what the web sends on each click).
- **Expected:** 502 `psp_unavailable` twice; then one approved payment, the one already charged.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `survives an unreachable payment provider and charges once on retry`

### TC-ORD-024 · Quantity limits 1–50

- **Module:** `@mr/contracts` · `CheckoutQuoteQuerySchema`, `PlacePurchaseSchema.listing.quantity`
- **Objective:** Quote and Buy now accept 1 to 50 units.
- **Preconditions:** listing with enough stock.
- **Test data:** 0, 1, 50, 51.
- **Steps:** 1) Quote and Buy now with each.
- **Expected:** 0 and 51 → 422 `validation_failed`; 1 and 50 accepted (50 needs stock ≥ 50).
- **Priority / type:** P2 · boundary · integration
- **Automated by:** Not automated (the cart's limit is TC-CRT-002; unit TC-ORD-016 covers 0).

### TC-ORD-025 · A listing that is not active cannot be bought now

- **Module:** catalog `CatalogReader.purchasable`
  (`apps/api/src/modules/catalog/application/catalog-reader.ts`)
- **Objective:** Paused listings are not for sale through "Comprar ahora".
- **Preconditions:** listing with status `paused`.
- **Test data:** quantity 1.
- **Steps:** 1) Quote. 2) Buy now.
- **Expected:** 409, `code: 'listing_unavailable'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `does not sell a paused listing through "Buy now"`

### TC-ORD-026 · Exactly one of `addressId` or `newAddress`

- **Module:** `@mr/contracts` · `PlacePurchaseSchema` refinements
- **Objective:** The purchase needs one shipping address source, and `listing` exactly when
  `from: 'listing'`.
- **Preconditions:** verified buyer with a saved address.
- **Test data:** both address fields; neither; `from: 'listing'` without `listing`.
- **Steps:** 1) Place with each body.
- **Expected:** 422, error path `addressId` (or `listing`).
- **Priority / type:** P2 · negative · integration
- **Automated by:** Not automated.

### TC-ORD-027 · Buying with someone else's saved address

- **Module:** identity `AddressService.get` used by `PurchaseService`
- **Objective:** Ownership check on addresses at checkout (IDOR).
- **Preconditions:** user A's address id; verified user B.
- **Test data:** B buys with `addressId` of A.
- **Steps:** 1) Place.
- **Expected:** 404, `code: 'address_not_found'`; no purchase and no reservation.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `purchase.int` › `checkout` ›
  `does not ship to someone else's saved address`

### TC-ORD-028 · Buying with a saved address

- **Module:** ordering · `PlacePurchaseSchema.addressId`
- **Objective:** A buyer can ship to a saved address (the demo buyer has one).
- **Preconditions:** verified buyer with a saved address.
- **Test data:** `addressId`.
- **Steps:** 1) Place.
- **Expected:** 201; `shippingAddress` copies the saved address.
- **Priority / type:** P2 · positive · integration
- **Automated by:** Not automated (all tests send `newAddress`).

## Cancelling a paid order (v0.5)

Either side can cancel with `POST /api/v1/orders/:id/cancel` until the package ships. While the
refund is on its way the order is `pending_cancel`, then `refunded`. The money side is in
[wallet.md](wallet.md) (TC-WAL-002 to TC-WAL-005, TC-WAL-012).

### TC-ORD-052 · The buyer cancels before it ships

- **Module:** ordering `OrderCancellationService`, `OrderPaidNotifier`
- **Objective:** The buyer gets the money back and the seller is told not to ship.
- **Preconditions:** a paid order of 1 unit, stock 3 → 2.
- **Test data:** reason `changed_mind`.
- **Steps:** 1) The buyer cancels. 2) Both read the order. 3) The seller dispatches.
- **Expected:** 200 `refunded`, no shipment, `cancellation` `{ by: 'buyer', reason }` for both;
  history pending_payment → paid → pending_cancel → refunded; stock 3; 409
  `shipment_cancelled`; "No despaches: cancelaron…" to the seller, "Te devolvimos el dinero…"
  to the buyer.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `cancellation.int` › `cancelling a paid order` ›
  `lets the buyer cancel before it ships, gives the money back and warns the seller`

### TC-ORD-053 · Reasons belong to each side, and orders to their people

- **Module:** ordering `OrderCancellationService`
- **Objective:** A cancellation says why, and strangers cannot cancel.
- **Preconditions:** a paid order.
- **Test data:** a stranger; buyer with `no_stock`; seller with `changed_mind`; an unknown reason.
- **Steps:** 1) Each one cancels.
- **Expected:** 404 `order_not_found`; 422 `invalid_cancel_reason` twice; 422; still `paid`.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `cancellation.int` › `cancelling a paid order` ›
  `asks each side for one of its own reasons, and hides the order from others`

### TC-ORD-054 · An order is shipped or refunded, never both

- **Module:** ordering `OrderCancellationService`, shipping `removeOrder` / `dispatch` (row lock)
- **Objective:** Cancelling and dispatching at once has a single winner (KI-004).
- **Preconditions:** a paid order with its label printed, six times.
- **Test data:** both requests in parallel.
- **Steps:** 1) Send both. 2) Read the order.
- **Expected:** one 200 and one 409: shipped and `paid` (`order_already_shipped`), or `refunded`
  and not shipped (`shipment_cancelled`).
- **Priority / type:** P1 · regression · integration (concurrency)
- **Automated by:** `cancellation.int` › `cancelling a paid order` ›
  `never both ships and refunds an order, whoever is faster`

### TC-ORD-055 · Lists filtered by where the orders are

- **Module:** ordering `GET /api/v1/orders?role=&status=`
- **Objective:** Payment, package and cancellation read as one status.
- **Preconditions:** a buyer with one order in each state and an unpaid one.
- **Test data:** `preparing`, `shipped`, `delivered`, `cancelled`, none.
- **Steps:** 1) List with each filter, as buyer and as seller.
- **Expected:** one order each, without mixing; without a filter all five, the unpaid included;
  the buyer has no sales.
- **Priority / type:** P2 · positive · integration
- **Automated by:** `cancellation.int` › `order lists by status` ›
  `filters purchases and sales by where they are`

### TC-ORD-056 · Sales nobody dispatches are cancelled

- **Module:** ordering `OrderCancellationService.cancelNotDispatched`, shipping `givenUpOrders`
- **Objective:** The buyer's money is never stuck with a seller who does not ship.
- **Preconditions:** three paid orders: 20 days past the deadline, 1 day past it, and one
  dispatched.
- **Test data:** two sweeps at once.
- **Steps:** 1) Sweep. 2) Read the orders.
- **Expected:** only the first is `refunded`, once, with `cancellation`
  `{ by: 'system', reason: 'not_dispatched' }`; its stock is back; each side gets its e-mail.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `cancellation.int` › `sales nobody dispatches` ›
  `are cancelled long after their deadline, with the money back`

## Charges whose answer was lost (v0.5)

### TC-PAY-014 · Found at the PSP: paid, not expired

- **Module:** payments `recoverCharge`, ordering `PurchaseSettlementService.recover`,
  `PurchaseExpiryService`
- **Objective:** Nobody pays for a purchase that expires (KI-003).
- **Preconditions:** the PSP charges but its answer is lost (502); the reservation is over.
- **Test data:** sweeps with the PSP down, then two at once with it up.
- **Steps:** 1) Pay. 2) Sweep while it is down. 3) Sweep when it is back.
- **Expected:** still `pending_payment` while down; then `paid`, one approved payment, one
  shipment, one unit sold.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `recovery.int` › `a charge whose answer was lost` ›
  `is found at the provider: the purchase is paid instead of expiring`

### TC-PAY-015 · Never received: expires when its time is over

- **Module:** same as TC-PAY-014
- **Objective:** A charge that never happened does not hold the stock for ever.
- **Preconditions:** the PSP is down when paying.
- **Test data:** a sweep before and one after the deadline, with the PSP up.
- **Steps:** 1) Pay. 2) Sweep. 3) End the reservation and sweep.
- **Expected:** 502; still open to retry; then `expired`, stock back, payment `rejected`
  (`not_received`).
- **Priority / type:** P1 · negative · integration
- **Automated by:** `recovery.int` › `a charge whose answer was lost` ›
  `expires the purchase once the provider confirms it never got the charge`

### TC-PAY-016 · Starting the checkout over does not charge again

- **Module:** ordering `PurchaseService.place`
- **Objective:** A buyer who did not see the answer and starts again is not charged twice.
- **Preconditions:** a cart purchase and a "Buy now" whose charges went through unanswered.
- **Test data:** placing each of them again.
- **Steps:** 1) Place from the cart. 2) Buy the same listing now.
- **Expected:** 409 `order_already_paid` both times; the first purchases are `paid`; stock 5 → 3.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `recovery.int` › `a charge whose answer was lost` ›
  `is not charged again when the buyer starts the checkout over`

### TC-PAY-013 · Payments survive a PSP restart

- **Module:** `apps/fake-psp` (`stateFile`)
- **Objective:** After a restart, charges can be refunded, replayed and settled.
- **Preconditions:** an `APRO` and a `CONT` payment; the fake PSP restarts with its state file.
- **Test data:** the same idempotency key; a full refund.
- **Steps:** 1) Replay the charge. 2) Refund it. 3) Wait for the pending one.
- **Expected:** the same payment id; 201; the pending payment ends `approved`.
- **Priority / type:** P2 · regression · unit
- **Automated by:** `server.test.ts` › `restarting with a state file` ›
  `remembers payments, can refund them and settles the pending ones`

## Fake PSP (`TC-PSP`)

| ID         | Objective                                    | Test data → expected                                                                                            | Priority / type        | Automated by                                                                                                                  |
| ---------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| TC-PSP-001 | Approve `APRO`, reject `OTHE`                | `APRO` → 201 approved, `cardLastFour: '3704'`; `OTHE` → rejected                                                | P1 · positive · unit   | `apps/fake-psp/src/server.test.ts` › `POST /v1/payments` › `approves a charge with cardholder APRO and rejects one with OTHE` |
| TC-PSP-002 | Replay the first response for a repeated key | same key twice → 200, same `id`                                                                                 | P1 · regression · unit | `server.test.ts` › `POST /v1/payments` › `replays the first response for a repeated idempotency key`                          |
| TC-PSP-003 | Require an idempotency key                   | no header → 400                                                                                                 | P2 · negative · unit   | `server.test.ts` › `POST /v1/payments` › `requires an idempotency key`                                                        |
| TC-PSP-004 | Holder names ignore case                     | `apro` → approved, `accredited`                                                                                 | P2 · positive · unit   | `apps/fake-psp/src/test-cards.test.ts` › `outcomeFor` › `approves a payment when the cardholder is APRO`                      |
| TC-PSP-005 | `CONT` stays pending                         | `CONT` → pending                                                                                                | P2 · positive · unit   | `test-cards.test.ts` › `outcomeFor` › `leaves a payment pending when the cardholder is CONT`                                  |
| TC-PSP-006 | Unknown holders are rejected                 | "John Doe" → rejected                                                                                           | P2 · negative · unit   | `test-cards.test.ts` › `outcomeFor` › `rejects a payment for any cardholder that is not a test name`                          |
| TC-PSP-007 | Named rejections carry their reason          | `FUND` → `cc_rejected_insufficient_amount`; `SECU` → `…bad_filled_security_code`; `EXPI` → `…bad_filled_date`   | P3 · positive · unit   | Not automated (`apps/fake-psp/src/test-cards.ts`)                                                                             |
| TC-PSP-008 | `CONT` waits, then a signed webhook          | `CONT` with 6 installments → pending; resolve approved → `accredited`; one webhook whose `x-signature` verifies | P1 · positive · unit   | `server.test.ts` › `pending payments and webhooks` › `keeps CONT pending until resolved, then sends a signed webhook`         |
| TC-PSP-009 | Webhooks are retried                         | receiver fails twice → delivered on the third try                                                               | P1 · regression · unit | `server.test.ts` › `pending payments and webhooks` › `retries the webhook until the receiver accepts it`                      |
| TC-PSP-010 | Only pending payments can be resolved        | resolve an approved payment → 409                                                                               | P2 · negative · unit   | `server.test.ts` › `pending payments and webhooks` › `only resolves pending payments`                                         |
| TC-PSP-011 | `CONT` approves itself after the delay       | `pendingResolveMs: 10` → approved                                                                               | P2 · positive · unit   | `server.test.ts` › `pending payments and webhooks` › `approves CONT on its own after the configured delay`                    |
| TC-PSP-012 | Partial refunds, never more than paid        | `1999900` paid (minor units): refund `999900` → still approved; `1000001` → 409; `1000000` → `refunded`         | P1 · boundary · unit   | `server.test.ts` › `POST /v1/payments/:id/refunds` › `refunds in parts, never more than was paid, and marks a full refund`    |
| TC-PSP-013 | A repeated refund key replays                | same key twice → 200, same id, refunded once                                                                    | P1 · regression · unit | `server.test.ts` › `POST /v1/payments/:id/refunds` › `replays a repeated key instead of refunding twice`                      |
| TC-PSP-014 | Only approved payments can be refunded       | rejected payment → 409                                                                                          | P2 · negative · unit   | `server.test.ts` › `POST /v1/payments/:id/refunds` › `refuses payments that were not approved`                                |
| TC-PSP-015 | Payments found by reference                  | `search?externalReference=` → its payments; unknown → none; missing → 400                                       | P2 · positive · unit   | `server.test.ts` › `POST /v1/payments` › `finds the payments of a reference`                                                  |
| TC-PSP-016 | Payouts to a bank account                    | same key twice → one payout; account ending in 0000 → `rejected`; short account → 400                           | P1 · positive · unit   | `server.test.ts` › `POST /v1/payouts` › `pays once per key and refuses accounts ending in 0000`                               |

Preconditions: none (`buildServer` with Fastify `inject`, or the pure `outcomeFor`). The webhook
cases start a local Fastify receiver on a random port.
