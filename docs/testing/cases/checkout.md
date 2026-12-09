# Checkout, orders and payments test cases (`TC-ORD`, `TC-PSP`)

Conventions: [`../README.md`](../README.md#conventions). `purchase.int` is
`apps/api/test/purchase.int.test.ts`; `product.int` is `apps/api/test/product.int.test.ts`.
Helpers: `TEST_ADDRESS` (Bogotá, no postal code) and `card(holder)` (card `4509 9535 6623 3704`,
`11/30`, `123`). The cardholder name decides the fake PSP outcome.

## Ordering and payments API

### TC-ORD-001 · Quote with flat shipping

- **Module:** ordering · `GET /api/v1/checkout/quote`
- **Objective:** The checkout shows subtotal, shipping and total before ordering.
- **Preconditions:** verified buyer; listing at COP 10,000.
- **Test data:** `quantity=2`.
- **Steps:** 1) Request the quote.
- **Expected:** subtotal `2000000`, shipping `990000` (COP 9,900), total `2990000` (minor units).
- **Priority / type:** P1 · positive · integration
- **Automated by:** `purchase.int` › `checkout` › `quotes the price with flat shipping`

### TC-ORD-002 · Buy: rejected payment frees stock, retry approves, both sides get email

- **Module:** ordering, payments, catalog stock, notifications (outbox → email)
- **Objective:** The full order life cycle keeps stock consistent and records history.
- **Preconditions:** verified seller and buyer; listing with stock 3.
- **Test data:** quantity 2; holders `OTHE` then `APRO`.
- **Steps:** 1) `POST /api/v1/orders` with `newAddress`. 2) Pay with `OTHE`. 3) Pay with `APRO`. 4) `GET /api/v1/orders/:id`. 5) Seller `GET /api/v1/orders?role=seller`. 6) Relay the outbox.
- **Expected:** 201 `pending_payment`, address city Bogotá, country CO, stock 1; rejected →
  200 `{ status: 'rejected', orderStatus: 'payment_rejected' }`, stock 3; approved →
  `{ approved, paid }`, stock 1; history `pending_payment, payment_rejected, pending_payment,
paid`; the order is in the seller's sales; emails "Tu compra está confirmada…" to the buyer and
  "¡Vendiste!…" to the seller.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `buys: rejected payment gives stock back, retry approves, emails both sides`

### TC-ORD-003 · Same Idempotency-Key replays without charging twice

- **Module:** payments · idempotency
- **Objective:** A retried payment request returns the first outcome; a new key on a paid order is
  refused.
- **Preconditions:** pending order.
- **Test data:** holder `APRO`, one key used twice, then a new key.
- **Steps:** 1) Pay with key K. 2) Pay again with K. 3) Pay with a new key.
- **Expected:** second call 200 with the same `paymentId`; one payment row for the order; third
  call 409 `order_already_paid`.
- **Priority / type:** P1 · regression · integration
- **Automated by:** `purchase.int` › `checkout` ›
  `replays a payment with the same Idempotency-Key without charging twice`

### TC-ORD-004 · No overselling

- **Module:** catalog stock reservation
- **Objective:** An order larger than the stock is refused.
- **Preconditions:** listing with stock 1.
- **Test data:** quantity 2.
- **Steps:** 1) Place the order.
- **Expected:** 409, `code: 'out_of_stock'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` › `refuses to oversell`

### TC-ORD-005 · Ordering needs a verified email

- **Module:** identity guard `@RequireVerifiedEmail()` on `POST /api/v1/orders`
- **Objective:** Actions with consequences ask for a verified email.
- **Preconditions:** unverified user.
- **Test data:** any listing.
- **Steps:** 1) Place an order.
- **Expected:** 403, `code: 'email_not_verified'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` › `requires a verified email to place an order`

### TC-ORD-006 · Other people's orders are invisible; no buying your own listing

- **Module:** ordering · ownership checks
- **Objective:** A stranger cannot read or pay someone else's order; a seller cannot buy their
  own listing.
- **Preconditions:** buyer's pending order; another verified user.
- **Test data:** holder `APRO`.
- **Steps:** 1) Stranger `GET /api/v1/orders/:id`. 2) Stranger pays it. 3) Seller orders their
  own listing.
- **Expected:** 404; 404; 409 `cannot_buy_own_listing`.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** `purchase.int` › `checkout` ›
  `hides other people's orders and blocks buying your own listing`

### TC-ORD-007 · Paying needs an Idempotency-Key

- **Module:** ordering · `POST /api/v1/orders/:id/payments`
- **Objective:** Payment-like endpoints refuse calls without the header.
- **Preconditions:** pending order.
- **Test data:** no `Idempotency-Key`.
- **Steps:** 1) Pay.
- **Expected:** 400, `code: 'idempotency_key_required'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** `purchase.int` › `checkout` › `requires an Idempotency-Key header to pay`

### TC-ORD-008 · A listing with variations needs one, from that listing

- **Module:** catalog `purchasable` · `POST /api/v1/orders`
- **Objective:** The buyer must pick a variation, and it must belong to the listing.
- **Preconditions:** "Tenis Aurora" with variations; "Morral simple" without.
- **Test data:** no `variationId`; a random `variationId` on the plain listing.
- **Steps:** 1) Order the shoes without a variation. 2) Order the backpack with a foreign id.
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
- **Steps:** 1) Order Negro/41.
- **Expected:** 409 `out_of_stock`; listing stock still 5.
- **Priority / type:** P1 · boundary · integration
- **Automated by:** `product.int` › `buying a variation` ›
  `cannot take more than the variation has, even if the listing has more`

### TC-ORD-011 · Variation and listing stock move together

- **Module:** catalog stock, payments
- **Objective:** Reserve, release and sale update the variation and the listing at once.
- **Preconditions:** Blanco/41 stock 3, listing 5.
- **Test data:** quantity 2; holders `OTHE`, then `APRO`.
- **Steps:** 1) Order. 2) Pay `OTHE`. 3) Pay `APRO`.
- **Expected:** 201 with label "Color: Blanco · Talla: 41", variation 1 / listing 3; after the
  rejection 3 / 5; after approval `paid`, variation `availableQuantity: 1, soldQuantity: 2`,
  listing 3.
- **Priority / type:** P1 · positive · integration
- **Automated by:** `product.int` › `buying a variation` ›
  `moves the stock of the variation and the listing together`

## Ordering domain (unit)

| ID         | Objective                              | Test data → expected                                                          | Priority / type      | Automated by (`apps/api/src/modules/ordering/domain/order.test.ts` ›)         |
| ---------- | -------------------------------------- | ----------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------- |
| TC-ORD-012 | Flat shipping below the free threshold | 2 × COP 19,900 → subtotal 39,800, shipping 9,900, total 49,700                | P1 · positive · unit | `priceOrder` › `adds the flat shipping fee below the free-shipping threshold` |
| TC-ORD-013 | Free shipping from the threshold on    | 2 × COP 39,950 = 79,900 → shipping 0, total 79,900                            | P1 · boundary · unit | `priceOrder` › `ships for free from the threshold on`                         |
| TC-ORD-014 | Rates follow the price currency        | ARS 100 → shipping 2,500                                                      | P3 · positive · unit | `priceOrder` › `uses the rates of the price currency`                         |
| TC-ORD-015 | Currencies without rates are refused   | USD → `RangeError`                                                            | P3 · negative · unit | `priceOrder` › `refuses currencies without shipping rates`                    |
| TC-ORD-016 | Quantity must be positive              | quantity 0 → `RangeError`                                                     | P2 · boundary · unit | `priceOrder` › `rejects non-positive quantities`                              |
| TC-ORD-017 | Paying is allowed only while waiting   | `pending_payment`, `payment_rejected` → true; `paid`, `cancelled` → false     | P1 · positive · unit | `order status` › `allows paying only while waiting for a successful payment`  |
| TC-ORD-018 | Payment outcome → order status         | approved → `paid`; pending → `pending_payment`; rejected → `payment_rejected` | P1 · positive · unit | `order status` › `maps payment outcomes to order statuses`                    |

Preconditions: none (pure functions). Steps: call the function with the test data.

## Storefront journey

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
- **Note:** timed out once in a parallel local run (known issue KI-001, see
  [`../ci.md`](../ci.md#flaky-e2e-ki-001)).

## Not automated

### TC-ORD-020 · A pending payment (`CONT`) keeps the order waiting

- **Module:** ordering `CheckoutService.pay`
  (`apps/api/src/modules/ordering/application/checkout.service.ts`), `statusAfterPayment`
- **Objective:** A `pending` outcome leaves the order in `pending_payment` with the stock still
  reserved and no history change.
- **Preconditions:** pending order.
- **Test data:** holder `CONT`.
- **Steps:** 1) Pay. 2) Read the order and the stock.
- **Expected:** `orderStatus: 'pending_payment'`; stock unchanged since the order; no
  `order.paid` event.
- **Priority / type:** P2 · positive · integration
- **Automated by:** Not automated (unit parts: TC-ORD-018, TC-PSP-005).

### TC-ORD-021 · An Idempotency-Key cannot be reused for another order

- **Module:** payments `PaymentService`
  (`apps/api/src/modules/payments/application/payment.service.ts`)
- **Objective:** A key already used by another order or payer is refused.
- **Preconditions:** two pending orders of the same buyer.
- **Test data:** key K, holder `APRO`.
- **Steps:** 1) Pay order A with K. 2) Pay order B with K.
- **Expected:** 409, `code: 'idempotency_key_reused'`; order B stays unpaid.
- **Priority / type:** P1 · negative · integration
- **Automated by:** Not automated.

### TC-ORD-022 · Idempotency-Key length 8–128

- **Module:** `OrdersController.pay` (`apps/api/src/modules/ordering/http/orders.controller.ts`)
- **Objective:** Too short or too long keys count as missing.
- **Preconditions:** pending order.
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
- **Steps:** 1) Pay. 2) Start the PSP. 3) Pay again with K.
- **Expected:** 502 `psp_unavailable`; then one approved payment.
- **Priority / type:** P1 · negative · integration
- **Automated by:** Not automated.

### TC-ORD-024 · Quantity limits 1–50

- **Module:** `@mr/contracts` · `CheckoutQuoteQuerySchema`, `PlaceOrderSchema`
- **Objective:** Quote and order accept 1 to 50 units.
- **Preconditions:** listing with enough stock.
- **Test data:** 0, 1, 50, 51.
- **Steps:** 1) Quote and order with each.
- **Expected:** 0 and 51 → 422 `validation_failed`; 1 and 50 accepted (50 needs stock ≥ 50).
- **Priority / type:** P2 · boundary · integration
- **Automated by:** Not automated (unit TC-ORD-016 covers quantity 0 in the domain only).

### TC-ORD-025 · A listing that is not active cannot be bought

- **Module:** catalog `CatalogReader.purchasable`
  (`apps/api/src/modules/catalog/application/catalog-reader.ts`)
- **Objective:** Paused listings are not for sale.
- **Preconditions:** listing with status `paused`.
- **Test data:** quantity 1.
- **Steps:** 1) Quote. 2) Order.
- **Expected:** 409, `code: 'listing_unavailable'`.
- **Priority / type:** P1 · negative · integration
- **Automated by:** Not automated.

### TC-ORD-026 · Exactly one of `addressId` or `newAddress`

- **Module:** `@mr/contracts` · `PlaceOrderSchema` refinement
- **Objective:** The order needs one shipping address source.
- **Preconditions:** verified buyer with a saved address.
- **Test data:** both fields; neither.
- **Steps:** 1) Order with each body.
- **Expected:** 422, error path `addressId`.
- **Priority / type:** P2 · negative · integration
- **Automated by:** Not automated.

### TC-ORD-027 · Ordering with someone else's saved address

- **Module:** identity `AddressService.get` used by checkout
- **Objective:** Ownership check on addresses (IDOR).
- **Preconditions:** user A's address id; verified user B.
- **Test data:** B orders with `addressId` of A.
- **Steps:** 1) Order.
- **Expected:** 404, `code: 'address_not_found'`; no order created.
- **Priority / type:** P1 · negative · integration (security)
- **Automated by:** Not automated.

### TC-ORD-028 · Ordering with a saved address

- **Module:** ordering · `PlaceOrderSchema.addressId`
- **Objective:** A buyer can ship to a saved address (the demo buyer has one).
- **Preconditions:** verified buyer with a saved address.
- **Test data:** `addressId`.
- **Steps:** 1) Order.
- **Expected:** 201; `shippingAddress` copies the saved address.
- **Priority / type:** P2 · positive · integration
- **Automated by:** Not automated (all tests send `newAddress`).

## Fake PSP (`TC-PSP`)

| ID         | Objective                                    | Test data → expected                                                                                          | Priority / type        | Automated by                                                                                         |
| ---------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------- |
| TC-PSP-001 | Approve `APRO`, reject `OTHE`                | `APRO` → 201 approved, `cardLastFour: '3704'`; `OTHE` → rejected                                              | P1 · positive · unit   | `apps/fake-psp/src/server.test.ts` › `POST /v1/payments` › `approves APRO and rejects OTHE`          |
| TC-PSP-002 | Replay the first response for a repeated key | same key twice → 200, same `id`                                                                               | P1 · regression · unit | `server.test.ts` › `POST /v1/payments` › `replays the first response for a repeated idempotency key` |
| TC-PSP-003 | Require an idempotency key                   | no header → 400                                                                                               | P2 · negative · unit   | `server.test.ts` › `POST /v1/payments` › `requires an idempotency key`                               |
| TC-PSP-004 | Holder names ignore case                     | `apro` → approved, `accredited`                                                                               | P2 · positive · unit   | `apps/fake-psp/src/test-cards.test.ts` › `outcomeFor` › `approves APRO`                              |
| TC-PSP-005 | `CONT` stays pending                         | `CONT` → pending                                                                                              | P2 · positive · unit   | `test-cards.test.ts` › `outcomeFor` › `leaves CONT pending`                                          |
| TC-PSP-006 | Unknown holders are rejected                 | "John Doe" → rejected                                                                                         | P2 · negative · unit   | `test-cards.test.ts` › `outcomeFor` › `rejects unknown holders`                                      |
| TC-PSP-007 | Named rejections carry their reason          | `FUND` → `cc_rejected_insufficient_amount`; `SECU` → `…bad_filled_security_code`; `EXPI` → `…bad_filled_date` | P3 · positive · unit   | Not automated (`apps/fake-psp/src/test-cards.ts`)                                                    |

Preconditions: none (`buildServer` with Fastify `inject`, or the pure `outcomeFor`).
