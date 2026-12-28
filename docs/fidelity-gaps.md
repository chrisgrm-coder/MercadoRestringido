# Fidelity gaps: MercadoRestringido vs. Mercado Libre

**As of 2026-12-02, release v0.1.1** (Colombian storefront: es-CO, COP).

This document lists what keeps the project from looking and behaving almost like Mercado Libre,
and the order in which the remaining MVP closes those gaps. Feature details live in
[module-research.md](module-research.md); effort lives in [plan.md](plan.md).

Every gap falls into one of four groups:

- **A. Deliberate**: stays as is unless a project decision changes.
- **B. Planned in the MVP**: closed by releases v0.2–v0.6.
- **C. Backlog**: outside the MVP, needed for an "almost faithful" copy.
- **D. Not reproducible**: real-world assets a local project cannot have.

## A. Deliberate

| Gap                                                   | Why                                                                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Own name, logo and palette, no Mercado Libre branding | `CLAUDE.md`: never copy real brand assets. Copying the identity would impersonate a real company; the UX is imitated, not the brand. |
| Everything simulated (PSP, carrier, email, clock)     | Educational, local and free                                                                                                          |
| One machine, no CDN, replicas or real traffic         | Infrastructure constraint of the project                                                                                             |
| One country site (Colombia) instead of 18             | Multi-site is ready in the i18n design but not built; see [architecture.md](architecture.md#sites-and-languages-i18n)                |

Resolved in v0.1.1: the storefront used to be in English. It is now Spanish (es-CO) with COP
prices, like Mercado Libre's Colombian site.

## B. Planned in the MVP (most visible first)

| Area                                                                              | v0.1.1 today                                                                                                                                                                           | Mercado Libre                                                                                                                                 |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [Catalog data](module-research.md#3-catalog-and-categories)                       | 40 listings, 8 leaf categories, SVG placeholders                                                                                                                                       | Millions of listings, thousands of categories, attributes, real photos                                                                        |
| [Header and home](module-research.md#2-home-and-navigation)                       | Search box, flat categories, user menu                                                                                                                                                 | Category mega-menu, cart, notification bell, "ship to" location, banner carousel, deals, recently viewed, footer                              |
| [Search](module-research.md#4-search-and-filters)                                 | `ILIKE` on titles, 4 sort orders, pages                                                                                                                                                | Weighted relevance; facets with counts (price, condition, free shipping, location, brand, attributes); autocomplete                           |
| [Product page](module-research.md#5-product-listing-page)                         | Gallery, price, stock, seller nickname, buy now                                                                                                                                        | Attributes, variations (colour × size), installments, strikethrough price and discount, delivery promise, seller reputation, Q&A, add to cart |
| [Selling](module-research.md#6-selling-create-and-manage-listings)                | **Missing**: listings only come from the seed                                                                                                                                          | Listing wizard, Classic/Premium types with fees, pause/edit, picture upload                                                                   |
| [Cart and checkout](module-research.md#7-cart-and-checkout)                       | Buy now for one listing                                                                                                                                                                | Persistent multi-seller cart, packs, delivery options, payment method and installments, reservation with a TTL                                |
| [Payments](module-research.md#8-payments-mercado-pago-like)                       | Card charge, pending payments with signed webhooks, interest-free installments, seller wallet on a double-entry ledger, full refunds, money release after the delivery and withdrawals | Debit, account balance, cash, installments with interest, partial refunds, chargebacks                                                        |
| [Shipping](module-research.md#9-shipping)                                         | v0.5: rates by zone, one package per seller, PDF label, tracking; no failed deliveries or returns, and no weight                                                                       | Label, tracking states, handling deadline, delivery estimate                                                                                  |
| [Post-sale](module-research.md#10-orders-purchases-sales-and-post-sale-messaging) | v0.5: one status for payment and package, filters, cancellations with a reason; no messaging or returns yet                                                                            | Combined status (preparing, on the way, delivered), cancellations, masked buyer–seller messaging                                              |
| [Questions](module-research.md#11-pre-sale-questions-and-answers)                 | Missing                                                                                                                                                                                | Public Q&A on every listing with moderation                                                                                                   |
| [Notifications](module-research.md#12-notifications)                              | v0.5: bell with a live unread count, e-mails                                                                                                                                           | In-app bell with unread count                                                                                                                 |
| [Account](module-research.md#1-identity-and-account)                              | Sign-in and sign-up                                                                                                                                                                    | Profile, address book, password change, seller mode with a verified phone                                                                     |
| [Back office](module-research.md#13-backoffice-and-moderation)                    | None (an admin user and clock endpoints only)                                                                                                                                          | Moderation, users, settings, simulation tools                                                                                                 |

Known technical limits of v0.1 (from [plan.md](plan.md)):

- Unpaid orders keep their stock reserved forever (fixed in v0.4: the reservation expires).
- Two concurrent payments with different keys on one order are not serialised (fixed in v0.4).
- Better Auth token expiry uses real time, not the simulated clock.

## C. Backlog (outside the MVP)

These are what turns an MVP marketplace into an "almost faithful" copy. See
[module-research.md](module-research.md#backlog-modules-out-of-mvp-scope).

- Trust:
  - seller reputation (five-colour thermometer, leader tiers);
  - product reviews with stars;
  - claims, returns and mediation (buyer protection).
- Engagement: favourites, browsing history and lists.
- Marketing: promotions, coupons, lightning deals and product ads.
- Sellers: seller dashboard.
- Ecosystem: membership subscriptions, official stores, help centre and classifieds.
- Security: 2FA, social sign-in and identity verification.
- Countries: more country sites (es-AR/ARS, es-MX/MXN, pt-BR/BRL) with per-site catalogs.

Estimate from [plan.md](plan.md): the v1 backlog is about 148 h (~440 % of a Pro week) and the
v2 backlog about 168 h (~500 %).

## D. Not reproducible

- Real scale and traffic.
- Recommendations and anti-fraud based on machine learning (replaced by deterministic SQL rules).
- A real financial ecosystem: payments, credit, banks.
- Own logistics network (fulfilment and same-day delivery can only be simulated).
- Native mobile apps (at most a responsive web app or PWA).

## Roadmap to close group B

The remaining MVP is about 220 h, roughly 660 % of a Pro week, or about 6.5 Pro weeks. Each
release can be tested by hand, like v0.1. They are ordered by how much they make the site feel
like the real thing per hour of work.

| Release | Theme                       | Closes                                                                                                                                                                                                | MVP phases  | Hours | Weekly Pro % |
| ------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----- | ------------ |
| v0.2    | It looks like a marketplace | Larger seed (~300 listings, ~40 categories, attributes); full product page (attributes, variations, installments, strikethrough price, Q&A); facets with counts and price range; mega-menu and footer | 2, 4, 5, 10 | 44    | ~130 %       |
| v0.3    | Anyone can sell             | Seller mode, listing wizard with picture upload (sharp), Classic/Premium with `FeeRule`, pause/edit, profile and address book                                                                         | 1, 3        | 36    | ~110 %       |
| v0.4    | Cart and simulated payments | Multi-seller cart, packs, stock reservation with a TTL, pending payments (CONT) with HMAC webhooks, installments, wallet and ledger, full refund                                                      | 6, 7        | 50    | ~150 %       |
| v0.5    | It arrives home             | Shipping (zones, fake carrier, PDF label, tracking on the accelerated clock), post-sale statuses, cancellations, messaging, in-app bell (SSE)                                                         | 8, 9, 11    | 52    | ~155 %       |
| v0.6    | MVP                         | Back office with moderation and simulation tools; full buy-and-sell E2E; hardening                                                                                                                    | 12, 13      | 38    | ~115 %       |

After the MVP, the step that adds the most fidelity is trust: reputation, reviews and claims.
