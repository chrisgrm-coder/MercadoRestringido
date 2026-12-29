# Plan and estimates (MVP)

**Decided 2026-12-02:**

- Scope is the **MVP only**. v1/v2 features stay as backlog in
  [module-research.md](module-research.md#backlog-modules-out-of-mvp-scope).
- Team: one developer + Claude Code.
- Effort is measured in **hours** and in **% of the Claude Pro plan's weekly usage limit**, not in
  dollars.
- Delivery is **release-driven**: thin end-to-end slices that can be tested by hand as early as
  possible (v0.1, v0.2, …), each one deepened in later releases.

## Usage model (Claude Pro)

- Anthropic does not publish fixed Pro numbers. There is a 5-hour session limit and a weekly
  limit, and Claude Code shares both with claude.ai. Check what is left with `/usage`.
- **Initial assumption (uncalibrated, ±50 %):** one hour of active work ≈ **3 % of the weekly
  limit**, so about 33 h of work per Pro week. Heavy sessions hit the 5-hour window first; plan
  1.5–2 h of intensive work per window.
- Consequence: on Pro the calendar is bound by the weekly limit. The MVP (274 h) ≈ **8 Pro weeks**.
  Max (5×) would bring that to about 2 weeks of quota.
- Calibrate: read `/usage` before and after each block and log it below.

### Usage log

| Date       | Block                                          | Hours | Session % (before → after) | Weekly % (before → after) |
| ---------- | ---------------------------------------------- | ----- | -------------------------- | ------------------------- |
| 2026-12-02 | v0.1 blocks A–D (catalog, web, auth, checkout) |       |                            |                           |
| 2026-12-02 | v0.1.1 es-CO localization + fidelity analysis  |       |                            |                           |

## Releases

| Release  | Scope                                                                                                                                                | Hours | Weekly Pro % | Status  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------ | ------- |
| Phase 0  | Foundations: monorepo, Nest/Next, Prisma, auth base, Money, outbox + event bus, pg-boss, simulated clock, Mailpit, CI, lint                          | 30    | ~90 %        | ✅ done |
| **v0.1** | Vertical slice: public home, search, product page; sign-up/sign-in on demand; checkout with email check, address, simulated card; my purchases/sales | 24    | ~72 %        | ✅ done |
| v0.1.1   | Spanish (es-CO) storefront with COP, i18n dictionaries, Colombian addresses                                                                          | 9     | ~27 %        | ✅ done |
| v0.2     | It looks like a marketplace: larger seed, full product page (attributes, variations, installments, Q&A), facets, mega-menu (phases 2, 4, 5, 10)      | 44    | ~130 %       | ✅ done |
| v0.3     | Anyone can sell: seller mode, listing wizard with pictures, Classic/Premium fees, profile and addresses (phases 1, 3)                                | 36    | ~110 %       | ✅ done |
| v0.4     | Cart and simulated payments: multi-seller cart, reservation TTL, CONT + webhooks, installments, wallet and ledger, refund (phases 6, 7)              | 50    | ~150 %       | ✅ done |
| v0.5     | It arrives home: shipping and tracking, post-sale statuses, cancellations, messaging, in-app notifications (phases 8, 9, 11)                         | 52    | ~155 %       | ✅ done |
| v0.6     | MVP: back office, simulation tools, full buy-and-sell E2E, hardening (phases 12, 13)                                                                 | 38    | ~115 %       |         |

The order follows [fidelity-gaps.md](fidelity-gaps.md): the releases that make the site feel most
like Mercado Libre per hour come first. v0.1.1 was not in the original estimate (+9 h).

v0.1 pulled forward parts of phases 1, 2, 5, 6, 7 and 9, so the remaining MVP total does not grow.

## MVP phases

| #   | Part                                                                               | Hours   | Weekly Pro % | Status                                      |
| --- | ---------------------------------------------------------------------------------- | ------- | ------------ | ------------------------------------------- |
| 0   | Foundations                                                                        | 30      | 90 %         | ✅ done                                     |
| 1   | Identity & account: verification, profile, nickname, addresses, seller mode, roles | 16      | 48 %         | partly in v0.1                              |
| 2   | Catalog: category tree, attributes, variations, seeds                              | 14      | 42 %         | ✅ done (v0.2)                              |
| 3   | Listings: wizard, images (sharp), states, FeeRule, quick edit                      | 26      | 78 %         |                                             |
| 4   | Search: Meilisearch + FTS fallback, facets, sort, pagination, autocomplete         | 20      | 60 %         | ✅ done (v0.2)                              |
| 5   | Home and product page (gallery, installments, delivery estimate, seller box)       | 20      | 60 %         | mostly done (v0.2)                          |
| 6   | Cart & checkout (multi-seller, packs, stock reservation, idempotency)              | 24      | 72 %         | buy-now checkout in v0.1                    |
| 7   | Payments: HMAC webhooks, installments, wallet, ledger, delayed release, refund     | 30      | 90 %         | sync test-card charge in v0.1               |
| 8   | Shipping: postcode zones, FakeCarrier, PDF label, tracking, handling deadline      | 20      | 60 %         | ✅ done (v0.5 A); failed deliveries in v0.6 |
| 9   | Orders (purchases, sales, cancellations) and post-sale messaging                   | 20      | 60 %         | ✅ done (v0.5 B, E)                         |
| 10  | Questions & answers with regex moderation                                          | 8       | 24 %         | ✅ done (v0.2)                              |
| 11  | Notifications: in-app over SSE + React Email templates                             | 12      | 36 %         | in-app done (v0.5 D)                        |
| 12  | Backoffice: users, categories, moderation, settings, simulation tools              | 18      | 54 %         |                                             |
| 13  | MVP QA: Playwright buy/sell journeys, hardening                                    | 16      | 48 %         |                                             |
|     | **MVP total**                                                                      | **274** | **~820 %**   |                                             |

### Keeping usage down

- Use Sonnet for CRUD, UI and tests. Keep Opus for domain-critical work: payments, ledger, stock and checkout.
- Run one focused session per release with `/clear` in between. `CLAUDE.md` holds the conventions.
- Generate code from OpenAPI/Prisma instead of asking the model to write boilerplate.
- Avoid subagents and workflows except for research or review.

## Milestones and acceptance criteria

- **Phase 0 (done)** is accepted when:
  - `pnpm install && pnpm bootstrap && pnpm dev` starts everything natively.
  - lint, typecheck, test and build are green.
  - `/docs` serves the OpenAPI document and a test email arrives in Mailpit.
  - A clock advance reaches its handler through outbox → pg-boss.
- **v0.1 (done)** is accepted when the Playwright journey in `e2e/tests/purchase.spec.ts` passes:
  1. A guest searches and opens a product.
  2. "Comprar ahora" (buy now) asks them to sign up.
  3. They confirm their email from the link.
  4. They enter an address.
  5. An `OTHE` card is rejected and an `APRO` card is approved.
  6. The order shows up in "Mis compras" (my purchases) and the receipt email arrives.
- **MVP** is accepted when this Playwright journey passes:
  1. A seller publishes a listing.
  2. A buyer searches, filters, asks a question and adds items from two sellers to the cart.
  3. The buyer pays with APRO, CONT (pending, later approved) and OTHE (rejected, then retried).
  4. The shipment advances to delivered with the accelerated clock.
  5. The ledger releases the funds, and in-app and email notifications arrive.

## v0.1 — what exists now

- **catalog**: category tree, search (text, category incl. children, sort, pages), listing
  detail with the seller's public nickname. The `CatalogReader` reserves stock with a single
  conditional UPDATE, and a CHECK keeps stock non-negative.
- **identity**:
  - A nickname is generated at sign-up.
  - `pending_verification → active` on email verification, plus the password-reset email.
  - Addresses: the first one becomes the default, at most one default per user (partial unique index).
  - `@RequireVerifiedEmail()` and `IdentityReader`.
- **payments**: a `PaymentGateway` port with a fake PSP adapter. Every attempt is stored and keyed
  by `Idempotency-Key`, so retries never charge twice.
- **ordering**:
  - A quote with flat simulated shipping per currency (COP 9,900, free from COP 79,900).
  - Placing an order reserves stock and snapshots title, price and address.
  - Paying: a rejection returns the stock, a retry reserves it again, and an approval emits
    `ordering.order_paid` through the outbox, which emails the buyer and the seller.
- **web**:
  - A public home, search, product page, login/register with `?next=`, and a checkout with
    verify-email, address and payment steps.
  - My purchases and My sales.
  - `/status` shows system status.
- **Demo data**: `pnpm --filter @mr/api seed:demo` (also run by `pnpm bootstrap`) creates
  5 users, 8 leaf categories and 40 listings with generated pictures.
- **Tests**: unit and integration tests, plus 4 Playwright tests including the full purchase.

Known limitations, to be addressed in later releases:

- Abandoned unpaid orders keep their stock reserved; there is no expiry job yet (fixed in
  v0.4 B: reservations expire).
- Two concurrent payment attempts with different keys on the same order are not serialised
  (fixed in v0.4 B: one charge at a time per purchase).
- Better Auth token expiry uses real time, not the simulated clock.

## v0.2 — progress

**"It looks like a marketplace"** (see [fidelity-gaps.md](fidelity-gaps.md#roadmap-to-close-group-b)):

- ✅ A larger Spanish seed: 9 root and 38 leaf categories with attributes, 300 listings (47 with
  variations), 150 demo questions.
- ✅ Search module: Meilisearch with a PostgreSQL fallback behind one `SearchIndex` port, facets
  with counts, suggested price ranges, applied-filter chips, autocomplete. The index follows
  `catalog.listing_changed` and is rebuilt when the API starts.
- ✅ Product page: specifications, a colour/size picker (variations have their own stock and
  picture and can be bought), installments, struck-through price and % off.
- ✅ Questions and answers (phase 10): verified buyers ask, only the seller answers (once), regex
  moderation rejects contact details, emails on both sides, a seller inbox at
  `/account/questions`.
- ✅ Category mega-menu (hover, click and keyboard), shortcuts (deals, free shipping, newest)
  and a footer with categories, account and project links.
- ✅ Forms (sign-in, checkout, questions) use React form actions: a submit before hydration is
  replayed instead of being sent natively (which put the text, or a password, in the URL).

Known limitations added in v0.2:

- The limit of 5 open questions per buyer and listing is checked without a lock, so two
  simultaneous questions can exceed it by one.
- Search freshness depends on the outbox relay: a stock change shows up in search a moment later.

Known limitations added in v0.3:

- A seller's stock edit sets an absolute number; a payment rejected afterwards still gives its
  reserved units back on top of it.
- A listing that sells its last unit stays active with no stock (no automatic "paused: out of
  stock" yet).
- Uploaded pictures that never end up on a listing stay on disk (no clean-up job yet).
- The web edits price and stock only; title, description, characteristics and pictures can be
  changed through the API (`PATCH /listings/:id`) but not yet from "Publicaciones".
- The Next.js proxy cuts request bodies at 10 MB with a plain 500, so the web form checks the
  size before uploading; the API's own limit answers 413 `picture_too_large`.

## v0.3 — progress

**"Anyone can sell"** (phases 1 and 3), one commit per block:

- ✅ A. Seller mode, profile and address book:
  - `POST /me/seller` (verified email, seller terms) adds the `seller` role, stamps
    `seller_since` with the simulated clock and emits `identity.seller_enabled`. Idempotent.
  - `GET/PATCH /me/profile`: name, nickname (unique, 409 `nickname_taken`) and phone.
  - Address book: edit (`PUT`), make default, delete (the newest remaining one becomes the
    default). Someone else's address answers 404.
  - Web: public **Vender** page that asks only for what is missing (account → verified email →
    terms), "Mi cuenta" side navigation, **Mi perfil** and **Direcciones**.
- ✅ B. Listing types, fees and the seller's listing API:
  - `catalog.fee_rules`: rate in basis points plus a fixed fee per unit below a price, per
    currency and listing type; the leaf category's rule wins, then the root's, then the default.
    The migration adds the COP defaults (Classic 12 %, Premium 16.5 %, COP 2,900 below
    COP 60,000); the demo seed adds overrides for electronics, fashion and beauty. Fees and
    installments are whole pesos (`@mr/money` cash unit; half-even for fees, the first
    installments take the remainder).
  - Premium ranks first in relevance (`exposure` in both search backends) and is the only
    type with interest-free installments on the product page.
  - `GET /listing-types` (fee, net and installments for a price), `GET /categories/:id/attributes`
    (with suggested values), `POST /listings`, `PATCH /listings/:id`,
    `POST /listings/:id/{pause,activate,close}`, `GET /me/listings` (fees and status counts).
  - Rules: leaf categories only, the category's attributes (required ones, numbers parsed),
    consistent and unique variations, no contact details, discount above the price, title and
    condition locked after the first sale, closed is final, activating needs stock. Non-sellers
    get 403 `seller_mode_required`; someone else's listing answers 404.
- ✅ C. Picture upload: `POST /pictures` (multipart, seller mode, 10 MB) decodes every file
  with sharp, checks the real format (JPG, PNG, WebP, GIF, AVIF, HEIC; never SVG) and a
  500 px minimum, applies the EXIF orientation, drops metadata (GPS included) and stores a
  WebP of at most 1200 px in `storage/listings/<sellerId>/` (`STORAGE_DIR` overrides the
  folder; tests use a temporary one). Listings accept only the seller's own uploads, plus the
  pictures a listing already has when it is edited.
- ✅ D. Web listing wizard at `/sell/new` (category → characteristics and variations →
  price, condition and listing type with the live fee quote → pictures → preview) and
  "Publicaciones" at `/account/listings` (status tabs with counts, search, pause, reactivate,
  close, quick edit of price and stock per variation). The draft lives in the browser until
  "Publicar"; a reload starts it over.
- ✅ E. E2E (`e2e/tests/selling.spec.ts`): a visitor signs up from "Vender", confirms the
  e-mail, accepts the seller terms, publishes a Premium listing with two variations through the
  wizard (required field, oversized picture refused before upload), finds it in search with its
  installments, then pauses, reactivates, edits price and stock and closes it in
  "Publicaciones".

## v0.4 — progress

**"Cart and simulated payments"** (phases 6 and 7), one commit per block:

- ✅ A. Cart:
  - `ordering.carts` / `ordering.cart_items`. Guests get a cart too, behind an httpOnly
    `mr_cart` cookie (a random token, not the cart id), so filling a cart never asks for an
    account. The first cart call after signing in moves the guest's items into the user's cart
    (same item: quantities add up, capped at 50; the user's own listings are dropped) and clears
    the cookie.
  - `GET /cart`, `GET /cart/count`, `POST /cart/items`, `PATCH|DELETE /cart/items/:id`
    (`@AllowGuests()` on the session guard). Limits: 50 units per item
    (422 `cart_quantity_limit`), 50 different items (422 `cart_full`), the stock
    (409 `out_of_stock`); a variation is required when the listing has them; your own listing
    answers 409 `cannot_buy_own_listing`; an item of another cart answers 404
    `cart_item_not_found`. Mutations lock the cart row.
  - One package per seller, newest first; shipping is quoted per package, so one seller's
    items add up towards free shipping. Prices and stock are read live: paused, closed or sold
    out items show as unavailable and leave the totals; short stock counts only what is left;
    a changed price shows the old one.
  - Web: **Agregar al carrito** on the product page, cart icon with a badge in the header and
    `/cart` with quantity, remove and the purchase summary. The demo buyer starts with two
    items from two sellers.
  - Not yet: checking out the cart (block B). Guest carts are never cleaned up yet.
- ✅ B. Checkout from the cart, with expiring reservations:
  - `ordering.purchases` (one payment) → `ordering.packs` (one per seller, shipping quoted
    per pack) → orders (one per item). Each pack's shipping is split across its orders by
    subtotal in whole pesos, so orders add up to packs and packs to the purchase. "Buy now" is a
    one-order purchase: there is a single way to pay. The migration turns every existing order
    into a one-order purchase (same ids), and `payments.payments.order_id` became
    `purchase_id`.
  - `POST /purchases` (`from: listing | cart`) reserves every unit in one transaction (all or
    nothing), always locking rows in the same order (listing, then variation) so concurrent
    checkouts never deadlock. A cart with short stock answers 409 `cart_needs_review`; nothing
    buyable answers 409 `cart_empty`; unavailable items stay in the cart. A new cart checkout
    expires the buyer's earlier unpaid one, so stock is never held twice.
    `GET /purchases/:id`, `POST /purchases/:id/payments`. `POST /orders` and
    `POST /orders/:id/payments` are gone.
  - The reservation lasts `CHECKOUT_RESERVATION_MINUTES` (30) of simulated time. **A rejected
    payment now keeps it** (it used to give the stock back), so the buyer can retry. Unpaid
    purchases expire (orders cancelled, stock back) every minute (pg-boss cron), right after the
    simulated clock moves, and on the spot when someone pays too late (409 `checkout_expired`).
  - One charge at a time per purchase: `charging_since` is set under a row lock before calling
    the PSP; another attempt gets 409 `payment_in_progress`. It is measured in database time,
    not simulated time, so moving the clock never makes a live charge look abandoned; after
    60 s (PSP timeout: 10 s) a crashed attempt can be taken over. The same Idempotency-Key
    replays the first outcome, rejected ones included.
  - Approval pays every order, counts the sales, removes what was bought from the cart and emits
    `ordering.order_paid` per order ("¡Vendiste!" to each seller) and `ordering.purchase_paid`
    (one receipt to the buyer listing everything).
  - Event bus: handlers now take pg-boss jobs in batches of 20 and keep fetching while batches
    are full (it was one job per 2 s per queue, which delayed search indexing; see KI-001).
  - Web: **Continuar compra** in the cart, one checkout for "Buy now" and the cart (summary per
    seller, "Guardamos tus productos hasta las…", a link to start over when it expired), and a
    confirmation on "Mis compras" when several orders were paid.
  - Not yet: packs are not shown to sellers (v0.5, shipping).
- ✅ C. Pending payments and installments:
  - Fake PSP: `CONT` answers `pending`; the payment is approved after
    `FAKE_PSP_PENDING_SECONDS` (15), or approved/rejected from the buttons on its page or
    `POST /v1/sandbox/payments/:id/resolve`. Each change is announced by a webhook signed like
    Mercado Pago's (`x-signature: ts=…,v1=HMAC-SHA256("id:…;request-id:…;ts:…;")`), retried
    with backoff until it gets a 2xx. `GET /v1/payments/:id` returns the current state.
  - API `POST /payments/webhooks/fake-psp`: checks the signature (constant time, at most 5 min
    old, real time), then reads the payment back from the PSP; the body is only a hint. A
    pending payment that became approved or rejected is stored and `payments.payment_updated`
    is appended in the same transaction; repeats do nothing. An unknown payment answers 404 so
    the PSP retries (its charge request may not have come back yet).
  - Purchases get the status `payment_pending`: no other attempt (409
    `payment_in_progress`) and **no expiry while the PSP decides**, so a late approval always
    finds its stock. Approved → paid as before; rejected → `payment_rejected` (retry, or it
    expires at the deadline). If the webhook wins the race against the charge's own answer,
    the API trusts the stored payment status.
  - Installments: a purchase offers interest-free 3/6/12 installments (by total, same tiers as
    the product page) only when every item is a Premium listing; otherwise one payment. The
    count is validated (422 `installments_not_available`), stored on the payment and sent to
    the PSP. Installments with interest are not simulated.
  - Web: a **Cuotas** selector, and after `CONT` a "Estamos procesando tu pago" panel that
    polls the purchase and moves on by itself (paid → confirmation; rejected → retry).
  - The fake PSP lost its payments on restart until v0.5 C.
- ✅ D. Seller wallet and full refund (ADR 0007):
  - New `wallet` module and schema: an append-only double-entry ledger. A paid order books
    `psp_clearing` +total = `seller:<id>:pending` (items − fee) + `platform:fees` +
    `shipping:payable`. PostgreSQL rejects unbalanced transactions (deferred constraint
    trigger) and any update or delete. Written from `ordering.order_paid` /
    `ordering.order_refunded`, one transaction per order and type.
  - The fee is fixed on the order when it is placed (`orders.sale_fee_minor`, from the
    listing's type and category); only the seller sees it (`OrderDto.saleFee`).
  - `GET /wallet`: money to be released and available (0 until deliveries, v0.5), and the latest
    movements (price, fee, net). Web: **Mi dinero** in the account menu.
  - `POST /orders/:id/refund` (the seller; verified e-mail; Idempotency-Key): the fake PSP
    refunds the order's whole total on the purchase's payment (`POST /v1/payments/:id/refunds`,
    partial per order, `refunded` once all of it is back), then the order becomes `refunded`,
    its units go back on sale, the sale stops counting, the ledger reverses it (fee included)
    and the buyer is emailed. Once per order, ever: unique refund row per order and a PSP
    idempotency key derived from it, so double clicks and retries refund once.
  - Web: fee and "Recibes" on the sale, **Cancelar venta y devolver el dinero** with a
    confirmation, "Dinero devuelto" status for both sides.
  - Releases, withdrawals and cancellations by the buyer came in v0.5. Demo sellers start with an empty wallet: buy something to see it move.
- ✅ E. E2E (`e2e/tests/cart.spec.ts`): a guest adds products from two sellers, signs up at
  checkout and keeps the cart, confirms the e-mail, sees one block per seller with the cart's
  total and interest-free installments (both items are Premium), pays with `OTHE` (rejected,
  reservation kept), retries in 3 installments with `CONT` and waits until the fake PSP's signed
  webhook approves it: two orders on "Mis compras", an empty cart and one receipt.
  The E2E suite needs `pnpm services` (Meilisearch) running; Playwright starts only the API,
  the fake PSP and the web app.
- ✅ F. "Agregaste a tu carrito" panel (asked for after E: adding gave almost no feedback, so
  shoppers clicked again and silently added more units):
  - Web: **Agregar al carrito** opens a side panel (full screen on phones) built on the native
    modal `<dialog>` (`components/ui/sheet.tsx`: focus trap, Esc, inert page, focus back to the
    button, which now stays focusable while adding). It shows the item, its variation and how
    many units the cart now holds ("2 unidades en tu carrito"), how much more of that seller's
    products gives free shipping (with a progress bar; the cart page shows it per package too),
    "Más productos de <seller>" and "También te puede interesar", then **Ir al carrito** and
    **Seguir comprando**. Recommendations only link to their product page (no adding from the
    panel, by choice), and following one closes the panel.
  - API: `GET /listings/:id/recommendations` → `{ fromSeller, related }`, 6 each, from the
    search index: active and in stock, never the listing itself, never one listing in both
    lists; related is the leaf category topped up from its root. Search documents now carry
    `sellerId` (filterable in Meilisearch; a JSON filter in the Postgres fallback). Cart
    packages carry `freeShippingFrom` and `missingForFreeShipping`.
  - Tests: unit (missing for free shipping), integration (recommendations, seller filter),
    E2E in `cart.spec.ts` (panel, units, incentive, Esc and focus, recommendation link, "Ir al
    carrito").

## v0.5 — progress

- ✅ A. Shipping and tracking:
  - New `shipping` module and schema. Ordering opens one package per pack in the transaction that
    marks the purchase paid. `ShipmentDto` travels inside each order (`shipment`).
  - Zones (`shared/site/colombia.ts`): local, regional, national or remote, from the departments
    of the seller's default address (Bogotá without one) and of the buyer. Rates 9,900 / 12,900 /
    16,900 / 29,900, free from 79,900 per seller. The zone is stored on the pack when it is placed.
  - Dates count Colombian business days (weekends and the 18 public holidays): 2 to dispatch, then
    1 / 2 / 4 / 8 of transit.
  - Seller: `POST /shipments/:id/label` (PDF, 100 × 150 mm) and `POST /shipments/:id/dispatch`.
    A late dispatch is only shown, without penalty. Once dispatched, the sale cannot be refunded.
  - Carrier: the steps are planned at dispatch and recorded by a sweep (every minute, and when the
    clock advances) with their planned time, so jumping ahead leaves the same tracking.
    Each step emits `shipping.shipment_updated`; the buyer is emailed on pick-up and delivery.
  - Addresses choose the department from a list. Packs paid before v0.5 got a package too.
  - What it left out is in [Pending items](#pending-items).
- ✅ B. Post-sale statuses and cancellations:
  - `POST /orders/:id/cancel` `{ reason }` replaces `/refund`: the buyer or the seller, with a
    reason of their own list, until the package ships. New order status `pending_cancel` while the
    money is on its way; `OrderDto.cancellation` says who, why and when.
  - The item leaves its package and goes back on sale before the refund is asked for, so an order
    is never both shipped and refunded (KI-004). With the PSP down the refund is finished later.
  - Charges whose answer was lost are looked up at the PSP (`GET /v1/payments/search`) before a
    purchase expires or is replaced (KI-003). `PurchaseSettlementService` applies every outcome.
  - `GET /orders?status=` (preparing, shipped, delivered, cancelled) and its filters in **Mis
    compras** and **Mis ventas**. One badge combines payment, package and cancellation.
  - E-mails: "No despaches: cancelaron la compra…" to the seller.
  - What it left out is in [Pending items](#pending-items).
- ✅ C. The seller's money:
  - Release: a delivery notes when each of its sales is due (`wallet.releases`, 3 days later,
    `MONEY_RELEASE_DAYS`); a sweep books `pending` → `available` with what the ledger still owes.
    **Mi dinero** shows the dates to come.
  - Withdrawals: `PUT /wallet/bank-account` (invented banks; the API only shows the last four
    digits) and `POST /wallet/withdrawals` `{ amount }` with an Idempotency-Key. The money leaves
    the balance first and the fake PSP pays it (`POST /v1/payouts`); a rejection (accounts ending
    in `0000`) puts it back, and no answer is retried every minute. E-mails for both results.
  - Free shipping is paid by the seller (from block A): the rate of the zone, split across the
    pack's orders, fixed on the order and taken out of what they earn. Told when publishing, in
    **Publicaciones**, on the sale and in **Mi dinero**. Orders placed before keep no charge.
  - Sales nobody dispatches (from block B) are cancelled 3 business days after their deadline,
    with the money back and an e-mail to each side (`cancellation.by`: `system`).
  - The fake PSP keeps its payments in `.tools/fake-psp.json` (from v0.4), so a restart no longer
    loses pending payments nor makes old ones impossible to refund.
- ✅ D. In-app notifications:
  - New `notifications` module and schema. It only listens: sales, confirmed purchases,
    rejected pending payments, the package leaving and arriving, cancellations (to whoever did
    not cancel; to both when the site cancels), refunds, questions and answers, released money
    and withdrawals. One row per event and user with a type, its params and a link; the web
    writes the text from its dictionary, so the API keeps no copy in any language.
  - API: `GET /notifications` (newest first, by pages, with the unread count),
    `GET /notifications/unread`, `POST /notifications/read` `{ ids }` (only one's own),
    `POST /notifications/read-all`, and `GET /notifications/stream` (server-sent events with the
    unread count). Writers call `pg_notify` in their transaction, so open pages hear a change
    once it is committed, from any API process.
  - Released money emits `wallet.money_released` and e-mails the seller ("Ya puedes usar…").
  - Web: a bell in the header with the live count and the latest 8, and **Notificaciones** in Mi
    cuenta with "Ver más" and "Marcar todas como leídas". Opening one marks it read.
  - Demo seed: each seller and the demo buyer start with a few question notifications.
  - What it left out is in [Pending items](#pending-items).
- ✅ E. Messages after the sale:
  - New `messaging` module and schema. The pack is the conversation: its buyer and seller write
    to each other once it is paid (409 `pack_not_paid` before), anyone else gets 404.
    `GET /packs/:id/messages` (reading marks the other side's messages as read) and
    `POST /packs/:id/messages` `{ text }` (1 to 1000 characters, verified e-mail).
  - Contact details (phones, e-mails, links, social networks) are replaced with `***` instead
    of refusing the message, and the message says so.
  - `messaging.message_sent`: a `message_received` notification and an e-mail ("Tienes un
    mensaje sobre…") to the other side, linking to the conversation.
  - Web: **Mensajes** on the purchase and sale pages, with "Leído" on one's own messages. New
    messages appear by themselves: the bell's live stream tells the page to reload them.
  - Ordering exposes `PackReader` (who bought and sold a pack, and whether it was paid).
  - What it left out is in [Pending items](#pending-items).
- ✅ F. E2E of the whole journey:
  - `journey.spec.ts`, in two browsers: the buyer pays, the seller's bell goes up by itself and
    leads to the sale, they exchange messages (a phone shows as `***`), the seller prints the
    label and dispatches, the clock moves 10 days, the buyer sees "Entregado", the money is
    released and the seller adds a bank account and withdraws everything.
  - It moves the shared simulated clock, so it runs in its own Playwright project (`journey`),
    after the others, and puts the clock back. Run it alone with `--project journey --no-deps`.
  - `cancellation.spec.ts`: the buyer cancels before dispatch; the seller opens the
    `sale_cancelled` notification and sees "Venta cancelada" in **Mi dinero**.
  - Closes the browser gaps TC-SHP-016, TC-WAL-011, TC-WAL-023, TC-NOT-015 and TC-MSG-007.
    Notifications carry `data-link`, so tests pick the one of their own order.
  - What it left out is in [Pending items](#pending-items).

## Pending items

The single list of what finished blocks left out, with where each thing goes. A block that
leaves something out adds it here; the one that closes it takes it off.

| Pending                                                                                                                                  | From            | Goes to                 |
| ---------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------------- |
| A rejected withdrawal in the browser (TC-WAL-024; the API test covers it)                                                                | v0.5 F          | v0.6                    |
| E2E leave dated-ahead movements in the local database (the journey moves the shared clock); a per-package simulation tool would avoid it | v0.5 F          | v0.6 (simulation tools) |
| Unread messages shown in **Mis compras** and **Mis ventas** (today: the bell and the e-mail)                                             | v0.5 E          | v0.6                    |
| Demo conversations in the seed (it creates no purchases yet)                                                                             | v0.5 E          | v0.6 (simulation tools) |
| Moderating messages from the back office (reports, blocking)                                                                             | v0.5 E          | After the MVP           |
| A reminder to dispatch before the deadline (today only the cancellation is told)                                                         | v0.5 D          | v0.6                    |
| E-mails as React Email templates (today HTML strings in `shared/i18n/emails.ts`)                                                         | v0.5 D          | v0.6 (hardening)        |
| Notification preferences (turn a kind of e-mail or notification off)                                                                     | v0.5 D          | After the MVP           |
| Delivery estimate on the product page                                                                                                    | v0.5 A          | v0.6                    |
| The checkout summary is quoted to the default address and corrected after choosing another one, before paying                            | v0.5 A          | v0.6                    |
| Failed deliveries: the package comes back to the seller and the buyer is refunded                                                        | v0.5 A          | v0.6                    |
| A listing that sells its last unit stays active instead of pausing                                                                       | v0.3            | v0.6                    |
| Edit title, description, characteristics and pictures from **Publicaciones** (the API already can)                                       | v0.3            | v0.6                    |
| A stock edit racing with a rejected payment can end with extra units                                                                     | v0.3            | v0.6 (hardening)        |
| The limit of 5 open questions can be exceeded by one with simultaneous questions                                                         | v0.2            | v0.6 (hardening)        |
| Clean-up of guest carts and of uploaded pictures that no listing uses                                                                    | v0.3, v0.4      | v0.6 (hardening)        |
| Buttons to move the simulated clock from the site (today: the API docs)                                                                  | v0.5 A, C       | v0.6 (back office)      |
| Sessions and links expire in real time, not simulated                                                                                    | v0.1            | No plan to change       |
| Returns after shipping, claims, partial refunds; money held while a claim is open                                                        | v0.4, v0.5 A, B | After the MVP           |
| Cancellations and late dispatches affect the seller's reputation                                                                         | v0.5 A, B       | After the MVP           |
| Shipping by weight and size; the marketplace sharing the cost of free shipping                                                           | v0.5 A, C       | After the MVP           |
