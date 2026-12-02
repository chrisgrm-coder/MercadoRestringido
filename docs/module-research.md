# Module research — how a Mercado Libre-style marketplace works

Research compiled on 2026-12-02 from public sources: Mercado Libre and Mercado Pago developer
documentation, help centres and third-party seller guides (see [Sources](#sources)). Percentages,
deadlines and thresholds vary by country and over time; in the clone they are **configuration**,
never hard-coded. State names reuse those of the public Mercado Libre API where they exist.

**Scope:** the MVP builds modules 1–12 (plus QA). Modules marked _Backlog_ are documented for
completeness but are out of scope.

## Simulation principles (apply to every module)

| Real-world dependency     | Simulation                                                                      |
| ------------------------- | ------------------------------------------------------------------------------- |
| Payment gateway           | `apps/fake-psp`: test cardholder names force outcomes (APRO, CONT, OTHE, FUND…) |
| Carrier                   | `FakeCarrier`: zone/weight rates, PDF label, a job advances tracking states     |
| Email / SMS               | Mailpit local inbox (SMS codes are shown in the same inbox)                     |
| Time                      | Simulated clock `now = real + offset`, which admins can fast-forward            |
| Identity verification     | Approve/reject button in the backoffice                                         |
| Recommendation / fraud ML | Deterministic SQL rules                                                         |

---

## 1. Identity and account

**Purpose.** One account per person; the same account buys and, once enabled, sells.

| MVP                                                         | Later                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| Sign-up with email + password, email verification code/link | Social login (fake provider), 2FA (TOTP / SMS code)             |
| Sign-in, sign-out, password reset                           | Identity verification (document + "selfie") to sell or withdraw |
| Profile: name, unique public nickname, phone                | Business accounts and tax data                                  |
| Addresses CRUD with defaults                                | Active sessions list, sign out everywhere                       |
| Enable seller mode (accept terms, complete data)            | Block users from asking/buying                                  |

**Entities.** `User` (email, nickname unique, names, phone, status, roles, sellerEnabled,
identityVerified), `Address` (label, street, number, apartment, zip, city, state, country,
references, contact, isDefaultShipping), `Session`, `Verification`, `UserBlock`.

**Rules.** User lifecycle `pending_verification → active ⇄ suspended → banned`. Email and phone are
never shown to other users; the nickname is public. Selling requires seller mode and a verified
phone. Repeated failed sign-ins temporarily lock the account.

## 2. Home and navigation

Header with search, category mega-menu, account, cart and notifications; banner carousel; deals;
recently viewed; featured categories; footer. Later: personalised rows ("because you viewed…"),
best sellers, "ship to" postcode selector that changes delivery promises, campaign landings.

**Entities.** `Banner` (image, link, startsAt, endsAt, priority), `HomeSection` (type, config, order).
A banner shows only while `startsAt ≤ now < endsAt` (simulated clock).

## 3. Catalog and categories

**Purpose.** A category tree; each leaf category defines which attributes a listing must or may
have and which attributes create variations.

- Multi-level tree; listings only in leaf categories.
- Attributes typed as `string`, `number`, `number_unit`, `list`, `boolean`, tagged `required`,
  `filterable`, `variation_attribute`.
- Variations (colour × size) with their own stock, SKU and pictures; combinations must be unique.
- _Backlog:_ catalogue products shared by many sellers ("buy box"), category predictor from the
  title, size charts, classifieds categories (vehicles, real estate) without checkout.

**Entities.** `Category` (parentId, name, slug, path, isLeaf, buyingMode), `Attribute`,
`CategoryAttribute` (required, filterable, isVariationAttribute, order), `AttributeValue`.
Seeded with ~50–150 categories.

## 4. Search and filters

- Full-text search on title and attributes; autocomplete (popular queries + categories).
- Facets with counts: category, price range, condition, free shipping, location, brand and category
  attributes. Facets are computed over the filtered result set.
- Sort: relevance, lowest price, highest price. Paginated (~50 per page). Shareable URLs.
- Only `active` listings with stock appear.
- Simulated relevance: text match boosted by sales, conversion, seller reputation, listing type
  (Premium > Classic) and free shipping.
- _Backlog:_ spelling suggestions, synonyms, saved searches, sponsored results.

**Entities.** Search index document (itemId, title, categoryPath, attributes, price, condition,
freeShipping, sellerReputation, soldQuantity, listingType); `SearchQueryLog` feeds autocomplete.

## 5. Product (listing) page

Gallery (≤ 12 pictures), title, condition, units sold, price with strikethrough and discount,
installments ("6 × $X interest-free"), variation selector (out-of-stock combinations disabled),
quantity and stock hint ("last one!"), Buy now / Add to cart, delivery promise for the selected
postcode, attribute table, description, seller box (nickname, reputation, sales), questions and
answers, warranty and buyer protection notice.

Computed on view: delivery estimate (origin, destination, logistics type), installment plan, the
current effective price. Records an `ItemVisit` and the user's browsing history.

## 6. Selling: create and manage listings

**Wizard.** Title → category → required attributes → condition → variations → pictures → price →
stock → listing type → shipping → warranty → description → preview → publish.

**Listing types** (fees vary by category and country; stored in a `FeeRule` table):

| Type (API id)            | Exposure                       | Fee (reference, MX) | Installments                            |
| ------------------------ | ------------------------------ | ------------------- | --------------------------------------- |
| Free (`free`)            | Low, limited quantity/duration | 0 %                 | No                                      |
| Classic (`gold_special`) | High                           | ~8–16 %             | With interest for the buyer             |
| Premium (`gold_pro`)     | Highest                        | ~12.5–20.5 %        | Interest-free (seller absorbs the cost) |

A fixed per-unit fee applies below a price threshold. The MVP implements Classic and Premium.

**Listing states.**

```
draft ─publish─▶ under_review* ─ok─▶ active
active ─pause─▶ paused ─reactivate─▶ active
active ─stock = 0─▶ paused(out_of_stock) ─restock─▶ active
active|paused ─close─▶ closed ─relist─▶ (new listing) active
active ─moderation─▶ under_review | inactive(infringement) ─fix─▶ active
```

\* Automatic review: banned words or contact data send it to manual review.

**Entities.** `Item` (sellerId, categoryId, title, condition, listingType, status, subStatus, price,
originalPrice, currency, availableQuantity, soldQuantity, warranty, shippingMode, freeShipping,
description), `ItemVariation`, `ItemPicture`, `ItemAttributeValue`, `ItemPriceHistory`, `FeeRule`.

## 7. Cart and checkout

- Persistent cart (guest cart merged at sign-in), quantity changes with stock checks, "save for later".
- Grouped by seller; shipping is quoted per package.
- Checkout steps: address → delivery option per package → payment method → installments → review → confirm.
- "Buy now" skips the cart.
- **Multiple sellers:** one checkout creates one order per item, grouped into a `Pack` per seller,
  with **a single buyer payment** allocated across the orders.
- Stock is **reserved** with a TTL when checkout starts; price and stock are revalidated at confirmation.
- A user cannot buy their own listing.

**Entities.** `Cart`, `CartItem` (price snapshot), `CheckoutSession` (address, shipping selections,
payment method, installments, totals, status, expiresAt), `StockReservation`.

## 8. Payments (Mercado Pago-like)

**Methods simulated:** credit card with installments, debit card, account balance, cash voucher
(stays `pending` until "paid at a store" or expired).

**Payment states** (from Mercado Pago's public docs):

```
pending (waiting_payment | pending_challenge) ─▶ approved (accredited)
                                              ├─▶ rejected (cc_rejected_insufficient_amount, cc_rejected_other_reason, …)
                                              └─▶ cancelled (expired)
in_process (anti-fraud review) ─▶ approved | rejected
approved ─▶ refunded | partially refunded
```

**Seller money.** Proceeds are credited as _pending_ and become _available_ N days after delivery
(configurable). Fees and seller-paid shipping are deducted per sale. All balances derive from an
**immutable ledger**.

**Entities.** `Payment` (payerId, checkoutId, amount, method, installments, interest, status,
statusDetail, cardLast4), `PaymentAllocation` (payment → order), `Wallet`, `LedgerEntry` (type:
`sale_credit`, `sale_fee`, `shipping_fee`, `refund_debit`, `release`, …; amount ±; availableAt),
`Refund`, `InstallmentPlan`.

**Rules.** Approved → orders `paid`, stock committed. Rejected → retry allowed. Pending that
expires → cancel orders, release stock. MVP: full refunds; partial refunds and chargebacks are backlog.

## 9. Shipping

| Mode                                                    | Simulation                                                |
| ------------------------------------------------------- | --------------------------------------------------------- |
| Standard (drop-off / pickup by carrier) — **MVP**       | Seller prints label and dispatches; states advance by job |
| Fulfilment (stock in marketplace warehouse) — _Backlog_ | Warehouse stock, automatic transitions                    |
| Same/next-day by seller ("Flex") — _Backlog_            | Seller marks on the way / delivered                       |
| Pickup point — _Backlog_                                | `ready_for_pickup` + pickup code                          |

**Shipment states** (public API):

```
pending ─▶ handling (ready_to_print) ─▶ ready_to_ship (printed → dropped_off)
ready_to_ship ─▶ shipped (in_hub → out_for_delivery) ─▶ delivered
shipped ─▶ not_delivered (receiver_absent | wrong_address) ─▶ returned
any state before shipped ─▶ cancelled
```

**Quoting.** Zones by postcode prefix; origin/destination zones give a base rate adjusted by
weight/volume; ETA = handling days + transit days, skipping holidays. Free shipping above a
configurable price threshold (paid by the seller). Dispatching after `handlingDeadline` counts as
a late shipment.

**Entities.** `Shipment` (packId, logisticType, status, substatus, costs buyer/seller, tracking
number, label, handlingDeadline, estimatedDelivery), `ShipmentEvent`, `ShippingZone`,
`ShippingRate`, `Holiday`.

## 10. Orders, purchases, sales and post-sale messaging

Order states (public API): `payment_required`, `payment_in_process`, `paid`, `partially_refunded`,
`pending_cancel`, `cancelled`. The user-visible status combines order and shipment
("preparing", "on the way", "delivered").

- My purchases / My sales lists with filters (to prepare, in transit, delivered, cancelled).
- Buyer can cancel before dispatch; seller cancellation requires a reason and hurts reputation.
- Messaging per pack between buyer and seller; contact data (phones, emails, external links) is masked.
- When an order is paid: commit stock, create shipment, notify seller, record fee.
- An order is completed when it is delivered and the claim window has closed without a claim. The
  seller's money is released then.

**Entities.** `Order` (packId, buyerId, sellerId, itemId, variationId, quantity, unitPrice snapshot,
total, saleFee, status, cancelReason), `Pack`, `Conversation`, `Message` (moderationStatus).

## 11. Pre-sale questions and answers

Signed-in buyers ask on the listing; sellers answer from a pending-questions panel; answered
questions are public. States: `unanswered → answered`, `under_review → active | banned`,
`deleted`, `closed_unanswered` (listing closed). No questions on your own listing or when blocked
by the seller. Contact data is masked. Response time feeds seller metrics.

**Entities.** `Question` (itemId, sellerId, fromUserId, text, status, answerText, answeredAt).

## 12. Notifications

In-app notification centre (bell with unread count) plus emails. Typical events: payment
approved/rejected/pending, "you sold!", ship by deadline, shipment dispatched/delivered, question
received/answered, new message, listing paused (out of stock) or moderated.

**Architecture.** Modules publish domain events; a notifications module maps them to in-app
notifications and emails, respecting preferences (backlog).

**Entities.** `Notification` (userId, type, title, body, link, readAt), `NotificationPreference`
(backlog).

## 13. Backoffice and moderation

**MVP.** Users (search, suspend, ban); categories and attributes; listing moderation queue
(`under_review` approve/reject); question moderation; settings (fees, shipping rates, deadlines);
**simulation tools**: clock fast-forward, force payment/shipment outcomes, data generation.

_Backlog:_ fraud rules, banned-word lists, user reports, audit log viewer, fine-grained roles,
global dashboard, promotion approval.

---

## Backlog modules (out of MVP scope)

| Module                                                                | Summary                                                                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claims, returns, mediation (buyer protection)                         | Claim types (not received, damaged, different, regret); `claim → dispute` stages; return shipment flow; blocked seller balance; reputation impact |
| Seller reputation                                                     | Five-colour thermometer from claims, seller cancellations and late shipments over 60/365 days; "leader" tiers                                     |
| Product reviews                                                       | 1–5 stars, text, photos, helpful votes; only buyers who received the item                                                                         |
| Favourites, history, lists                                            | Hearts, browsing history, named shareable lists, price-drop alerts                                                                                |
| Promotions, coupons, ads                                              | Seller discounts, deal of the day, lightning deals, co-funded campaigns, coupons; CPC product ads with budgets and ACOS                           |
| Seller dashboard                                                      | Visits, conversion, revenue, monthly fee invoice, CSV export                                                                                      |
| Subscriptions (Meli+-like), official stores, help centre, classifieds | Membership benefits, brand stores, support tickets, contact-only listings                                                                         |

## Module dependency map

```
Identity ─▶ Catalog ─▶ Listings ─▶ Search / Product page ─▶ Cart & Checkout
                                                              │
                              Payments (ledger) ◀────────────┤
                                     │                        ▼
                                     └──────────▶ Orders ─▶ Shipping
Questions ◀─ Listings          Notifications ◀─ events from every module
Backoffice ─▶ acts on every module      Cross-cutting: simulated clock, outbox, event bus, settings
```

Build order: Identity → Catalog → Listings → Search/Product → Cart/Checkout → Payments → Orders →
Shipping, with Questions, Notifications and Backoffice alongside.

## Consolidated data model (MVP)

- **identity:** `User` 1–N `Address`, `Session`, `Account`, `Verification`
- **catalog:** `Category` (self-reference) N–N `Attribute` via `CategoryAttribute`; `Attribute` 1–N `AttributeValue`
- **listings:** `Item` 1–N `ItemVariation`, `ItemPicture`, `ItemAttributeValue`, `ItemPriceHistory`; `FeeRule`
- **search:** index documents + `SearchQueryLog`
- **cart/ordering:** `Cart` 1–N `CartItem`; `CheckoutSession` 1–N `StockReservation`; `Pack` 1–N `Order`; `Conversation` 1–N `Message`
- **payments:** `Payment` 1–N `PaymentAllocation`, `Refund`; `Wallet` 1–N `LedgerEntry`; `InstallmentPlan`
- **shipping:** `Shipment` 1–N `ShipmentEvent`; `ShippingZone`, `ShippingRate`, `Holiday`
- **qa:** `Question`
- **notifications:** `Notification`
- **platform:** `OutboxEvent`, `ProcessedEvent`, `SimClock`, `Setting`, `AuditLog`

Modelling rules: snapshot price/title/address/fee onto orders and shipments; the ledger is the
source of truth for money; every stateful entity has an explicit transition table and a status
history; modules reference each other by id only.

## Sources

- Mercado Libre developers: [selling fees](https://developers.mercadolibre.com.ar/comision-por-vender),
  [seller reputation](https://developers.mercadolibre.com.ar/reputacion-de-vendedores),
  [shipment handling](https://developers.mercadolibre.com.ar/en_us/shipment-handling),
  [manage shipments](https://developers.mercadolibre.com.ar/devsite/manage-shipments),
  [claims](https://developers.mercadolibre.com.ar/en_us/working-with-claims),
  [returns](https://developers.mercadolibre.com.ar/gestionar-devoluciones),
  [questions and answers](https://developers.mercadolibre.com.ar/gestiona-preguntas-respuestas),
  [promotions](https://developers.mercadolibre.com.ar/central-de-promociones)
- Mercado Pago developers: [payment status](https://www.mercadopago.com.ar/developers/es/docs/checkout-api-payments/response-handling/query-results)
- Third-party guides: Tiendanube (fees MX), UpSeller (Classic vs Premium), Nubimetrics (costs, reputation),
  Spomsolutions (reputation thresholds), Bloomberg Línea / Cronista / iProfesional (Meli+ subscriptions)
