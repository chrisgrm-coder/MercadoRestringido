# Testing guide and test-case catalog

This folder documents **what is tested, how, and what is not tested yet**. It complements the
short "Testing strategy" table in [`../architecture.md`](../architecture.md#testing-strategy).

| File                                               | Contents                                                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [`README.md`](README.md)                           | Conventions, suites, how to run them, coverage and gap summary                                                      |
| [`cases/platform.md`](cases/platform.md)           | `TC-PLT` system, problem details, clock, outbox, mail; `TC-MNY` money                                               |
| [`cases/identity.md`](cases/identity.md)           | `TC-IDN` sign-up, sessions, nickname, roles, addresses, auth on demand                                              |
| [`cases/catalog.md`](cases/catalog.md)             | `TC-CAT` categories, listing detail, pricing, variations, shipping, recommendations                                 |
| [`cases/search.md`](cases/search.md)               | `TC-SRC` faceted search, suggestions, index adapters, search URL state                                              |
| [`cases/selling.md`](cases/selling.md)             | `TC-SEL` fees, publishing, managing listings, pictures, listing wizard                                              |
| [`cases/cart.md`](cases/cart.md)                   | `TC-CRT` guest and signed-in cart, merge, added-to-cart panel                                                       |
| [`cases/checkout.md`](cases/checkout.md)           | `TC-ORD` purchases, reservations, concurrency; `TC-PAY` pending payments, webhooks, installments; `TC-PSP` fake PSP |
| [`cases/wallet.md`](cases/wallet.md)               | `TC-WAL` seller wallet, double-entry ledger, refunds                                                                |
| [`cases/shipping.md`](cases/shipping.md)           | `TC-SHP` zones, business days, packages, label, simulated carrier                                                   |
| [`cases/questions.md`](cases/questions.md)         | `TC-QNA` questions and answers, contact moderation                                                                  |
| [`cases/messaging.md`](cases/messaging.md)         | `TC-MSG` contact masking, buyer–seller messages after the sale                                                      |
| [`cases/notifications.md`](cases/notifications.md) | `TC-NOT` who hears what, the notifications API, the bell                                                            |
| [`cases/storefront.md`](cases/storefront.md)       | `TC-WEB` home, navigation, i18n, layout                                                                             |
| [`ci.md`](ci.md)                                   | CI pipeline: jobs, reports, artifacts, and proposals                                                                |
| [`results.md`](results.md)                         | How to read test results locally and with `gh`, and how to describe a test                                          |

The catalog describes the `main` branch after v0.4 "Cart and simulated payments" (December
2026).

## Conventions

### Case IDs

`TC-<AREA>-<NNN>`, for example `TC-CAT-012`. IDs are **stable**: never renumber or reuse one. A
removed case stays in its file marked **Retired** with the reason. New cases take the next free
number of their area.

| Prefix   | Area                                                          | File                     |
| -------- | ------------------------------------------------------------- | ------------------------ |
| `TC-PLT` | Platform: health, RFC 9457 problems, clock, outbox, dev tools | `cases/platform.md`      |
| `TC-MNY` | `@mr/money`                                                   | `cases/platform.md`      |
| `TC-IDN` | Identity: Better Auth, sessions, roles, nickname, addresses   | `cases/identity.md`      |
| `TC-CAT` | Catalog: categories, listing detail, pricing, variations      | `cases/catalog.md`       |
| `TC-SRC` | Search: listings search, facets, suggestions, index           | `cases/search.md`        |
| `TC-SEL` | Selling: fees, seller listing API, pictures, wizard           | `cases/selling.md`       |
| `TC-CRT` | Cart: guest cookie, merge, cart pricing, added-to-cart panel  | `cases/cart.md`          |
| `TC-ORD` | Ordering: quote, purchases, packs, reservations, stock        | `cases/checkout.md`      |
| `TC-PAY` | Payments: pending (`CONT`), signed webhooks, installments     | `cases/checkout.md`      |
| `TC-PSP` | `apps/fake-psp`                                               | `cases/checkout.md`      |
| `TC-WAL` | Wallet: ledger, sale fee, refunds                             | `cases/wallet.md`        |
| `TC-SHP` | Shipping: zones, dates, packages, label, carrier              | `cases/shipping.md`      |
| `TC-QNA` | Questions and answers                                         | `cases/questions.md`     |
| `TC-MSG` | Messaging: masking, post-sale conversations                   | `cases/messaging.md`     |
| `TC-NOT` | Notifications: rules, API, live count, bell                   | `cases/notifications.md` |
| `TC-WEB` | Storefront (Next.js) pages and helpers                        | `cases/storefront.md`    |

### Fields of a case

Every case has: **ID**, **module / feature**, **objective**, **preconditions**, **test data**,
**steps**, **expected result**, **priority**, **type** and **automated by**.

- **Priority**
  - **P1**: money, stock, auth, privacy or a core journey breaks. Must pass to merge.
  - **P2**: an important rule or a visible feature breaks; a workaround exists.
  - **P3**: cosmetic, developer tooling, or an edge case with little impact.
- **Type** has two parts:
  - Intent: `positive` (happy path), `negative` (invalid input, forbidden action),
    `boundary` (limits and thresholds), `regression` (pins a behaviour that is easy to break
    again, such as rounding or idempotency).
  - Level: `unit`, `integration`, `e2e` or `manual`.
- **Automated by**: `file › describe › test name`, exactly as written in the test, so it can be
  found with a text search. **Not automated** means the behaviour exists in the code (the source
  file is cited) but no test checks it. Those cases are the gap list.

Shopper-facing strings in expected results are quoted in Spanish (es-CO), as the UI shows them.

## Test suites

| Suite           | Location                      | Runner                              | Needs                                                | Command                                     |
| --------------- | ----------------------------- | ----------------------------------- | ---------------------------------------------------- | ------------------------------------------- |
| API unit        | `apps/api/src/**/*.test.ts`   | Vitest 4                            | nothing (pure functions)                             | `pnpm --filter @mr/api exec vitest run src` |
| API integration | `apps/api/test/*.int.test.ts` | Vitest 4 + real Nest app (`inject`) | PostgreSQL `mercado_test`; Meilisearch optional      | `pnpm --filter @mr/api test`                |
| Fake PSP unit   | `apps/fake-psp/src/*.test.ts` | Vitest 4 + Fastify `inject`         | nothing                                              | `pnpm --filter @mr/fake-psp test`           |
| Web unit        | `apps/web/src/**/*.test.ts`   | Vitest 4                            | nothing                                              | `pnpm --filter @mr/web test`                |
| Packages unit   | `packages/*/src/**/*.test.ts` | Vitest 4                            | nothing                                              | `pnpm --filter @mr/money test`              |
| End-to-end      | `e2e/tests/*.spec.ts`         | Playwright 1.65, Chromium           | PostgreSQL with migrations and demo data, built apps | `pnpm test:e2e`                             |

`pnpm test` runs every Vitest suite through Turborepo (`turbo run test`), API integration
included. `@mr/contracts` has a test script but no tests yet (`passWithNoTests`).

### How to run each suite

```bash
pnpm install && pnpm bootstrap                 # once: .env, tools, databases, migrations, demo data

# Unit tests only (no database): pass a path filter to Vitest
pnpm --filter @mr/api exec vitest run src      # API domain and helper tests
pnpm --filter @mr/web test
pnpm --filter @mr/fake-psp test
pnpm --filter @mr/money test

# API integration tests (PostgreSQL must be running; uses DATABASE_URL_TEST = mercado_test)
pnpm --filter @mr/api exec vitest run test     # all integration files
pnpm --filter @mr/api exec vitest run test/purchase.int.test.ts -t "refuses to oversell"

# Everything Vitest runs, in every package
pnpm test

# End-to-end (Playwright starts API, fake PSP and web unless they already run)
pnpm build                                     # e2e uses the production builds
pnpm --filter @mr/e2e install-browsers         # once
pnpm test:e2e
pnpm --filter @mr/e2e exec playwright test tests/purchase.spec.ts --headed
pnpm --filter @mr/e2e exec playwright show-report
```

### Test environment facts

- **Integration** (`apps/api/vitest.config.ts`, `apps/api/test/global-setup.ts`): one run applies
  the migrations to `mercado_test`, **truncates every application table** and drops the pg-boss
  schema, then starts an in-process fake PSP on port 4199 that never settles `CONT` payments on
  its own (tests resolve them and sign the webhook themselves). Files run one at a time
  (`fileParallelism: false`); tests in a file share state, so order inside a file matters. Mail is
  in memory, search uses the PostgreSQL adapter, dev tools are on, uploads go to a temporary
  `STORAGE_DIR`.
- **Do not advance the shared simulated clock in integration tests.** It emits
  `platform.clock_advanced`, whose handlers (purchase expiry, …) also reach the next test files.
  To test a deadline, move the record instead (for example `purchase.expiresAt`, see
  `checkout.int.test.ts`, or the dispatch date in `shipping.int.test.ts`).
- **Meilisearch contract**: `apps/api/test/search-index.int.test.ts` runs the same contract
  against the Meilisearch adapter **only when** `MEILI_URL/health` answers within 1 s; otherwise
  that block is skipped silently. Check the Vitest output for `skipped`.
- **E2E** (`e2e/playwright.config.ts`): `baseURL` `http://localhost:3000`, Chromium only,
  `retries: 1` on CI, `trace: retain-on-failure`. `fullyParallel: false` keeps the tests of one
  file in order, but spec files still run in parallel on the default workers (half the CPU
  cores); CI passes `--workers=1` (see [`ci.md`](ci.md#e2e)). Locally it
  reuses already running servers (`pnpm dev`); then mail is read from Mailpit instead of the API's
  memory inbox (`e2e/tests/support/inbox.ts`). Against `pnpm dev` with several workers some specs
  fail now and then (KI-001, `next dev` under parallel load): run against `pnpm build` +
  `next start`, or pass `--workers=1`.
- **The `journey` project moves the simulated clock.** `journey.spec.ts` (TC-SHP-016, TC-WAL-023,
  TC-NOT-015, TC-MSG-007) advances the shared clock 10 days to deliver a package and release
  its money, and moves it back when it ends. So it runs in its own Playwright project, after
  every other spec (`dependencies: ['chromium']`): if one of them fails it does not run. To run
  it alone: `pnpm --filter @mr/e2e exec playwright test --project journey --no-deps`. Against
  your local database it leaves traces: undispatched test sales past their deadline are
  cancelled, and its delivery, release and withdrawal are dated 10 days ahead (they come first
  in **Mi dinero**). It uses seller5 (`MUNDO_JUGUETE`) and "Rompecabezas 1000 piezas" `…0221`;
  `cancellation.spec.ts` uses "Esterilizador Arrullo Go 5" `…0265` from the same seller.
- **E2E needs Meilisearch.** Playwright starts the API, the fake PSP and the web app, but not
  Meilisearch: run `pnpm services` (or `pnpm dev`) first, or every catalog page fails.
- **E2E needs the fake PSP's default delay.** The cart journey (TC-ORD-038) waits for the fake
  PSP to approve a `CONT` payment on its own after `FAKE_PSP_PENDING_SECONDS` (15).
- **E2E depends on the demo seed** (`apps/api/scripts/seed-demo.ts`): users `buyer@demo.local` and
  `seller3@demo.local` (password `Password123!`), listing id `00000000-0000-7000-8000-000000000038`
  ("Tenis de lona blancos clásicos"), "Funda antigolpes" sold by `TECH_CORNER` at `$ 24.900`,
  categories "Tecnología › Celulares y smartphones", "Smart TV" listings. Since v0.3 and v0.4 also
  "Funda antigolpes" `…0006` and "Juego de sartenes" `…0015` (both Premium, TECH_CORNER and
  CASA_VIVA: the cart total is `$ 184.700`, and `$ 191.700` once shipped to Antioquia), "Camiseta básica Ruana" `…0175` (layout check),
  category "Ropa y Calzado › Calzado" with a required brand (wizard) and the fixture picture
  `e2e/tests/fixtures/sneaker.jpg`. Changing that seed can break E2E.
- **Test cards** (fake PSP): any card number; the holder name decides: `APRO` approved, `CONT`
  pending (approved after `FAKE_PSP_PENDING_SECONDS`, or by hand on `http://localhost:4100`),
  `OTHE`/`FUND`/`SECU`/`EXPI` and any other name rejected.

### Writing a new test

1. Add the case to the right `cases/*.md` file with the next free ID, or update the existing case.
2. Put unit tests next to the code (`*.test.ts`), API integration tests in `apps/api/test`
   (`*.int.test.ts`, helpers in `apps/api/test/helpers.ts`), browser journeys in `e2e/tests`.
3. Name the test after the behaviour, in English, and copy that name into **Automated by**.
4. If the E2E test needs data, add it to the demo seed (idempotent) and list it above.

## Coverage summary (main)

| Area                     | Cases | Automated | Not automated | Unit | Integration | E2E |
| ------------------------ | ----: | --------: | ------------: | ---: | ----------: | --: |
| Platform (`TC-PLT`)      |    13 |        10 |             3 |    4 |           6 |   0 |
| Money (`TC-MNY`)         |    13 |        13 |             0 |   13 |           0 |   0 |
| Identity (`TC-IDN`)      |    24 |        22 |             2 |    6 |          13 |   3 |
| Catalog (`TC-CAT`)       |    23 |        23 |             0 |   14 |           8 |   1 |
| Search (`TC-SRC`)        |    40 |        37 |             3 |   15 |          21 |   1 |
| Selling (`TC-SEL`)       |    42 |        42 |             0 |   24 |          17 |   1 |
| Cart (`TC-CRT`)          |    20 |        19 |             1 |    9 |           9 |   1 |
| Ordering (`TC-ORD`)      |    52 |        48 |             4 |   17 |          29 |   2 |
| Payments (`TC-PAY`)      |    16 |        16 |             0 |    3 |          13 |   0 |
| Fake PSP (`TC-PSP`)      |    16 |        15 |             1 |   15 |           0 |   0 |
| Wallet (`TC-WAL`)        |    24 |        23 |             1 |    7 |          14 |   2 |
| Shipping (`TC-SHP`)      |    18 |        18 |             0 |   11 |           6 |   1 |
| Questions (`TC-QNA`)     |    11 |         7 |             4 |    2 |           4 |   1 |
| Messaging (`TC-MSG`)     |     7 |         7 |             0 |    2 |           4 |   1 |
| Notifications (`TC-NOT`) |    17 |        17 |             0 |   11 |           5 |   1 |
| Storefront (`TC-WEB`)    |    14 |        14 |             0 |    8 |           0 |   6 |
| **Total**                |   350 |       331 |            19 |  161 |         149 |  21 |

A case can be checked by more than one level; the level columns count the main automated test.
Retired cases (TC-ORD-014, TC-ORD-017, TC-ORD-018) and TC-ORD-020, now covered by TC-PAY-001, are not
counted.

## Main gaps

Behaviour that exists in the code but no test checks, most important first. Each one is a
**Not automated** case in its file.

| Case       | Gap                                                                        | Priority |
| ---------- | -------------------------------------------------------------------------- | -------- |
| TC-ORD-022 | Idempotency-Key length limits (8–128)                                      | P2       |
| TC-ORD-024 | Quantity limits 1–50 on quote and Buy now                                  | P2       |
| TC-ORD-026 | `addressId` and `newAddress` together, or neither, answer 422              | P2       |
| TC-ORD-028 | Buying with a saved address (`addressId`)                                  | P2       |
| TC-SRC-037 | Meilisearch down answers 503 `search_unavailable` (the API still starts)   | P2       |
| TC-QNA-009 | Asking on a listing that is not active answers 409 `listing_unavailable`   | P2       |
| TC-PLT-011 | Dev tools answer 404 when `ENABLE_DEV_TOOLS` is off                        | P2       |
| TC-CRT-020 | A cart holds at most 50 lines (422 `cart_full`)                            | P3       |
| TC-WAL-024 | A rejected withdrawal shown in the browser (account ending in 0000)        | P3       |
| TC-IDN-014 | Address limit (10) answers 422 `address_limit`                             | P3       |
| TC-QNA-008 | Question and answer length limits (5–500)                                  | P3       |
| TC-QNA-010 | Seller inbox filter `status=answered` and public list order (newest first) | P3       |
| TC-PSP-007 | `FUND`, `SECU`, `EXPI` cardholders and their `statusDetail`                | P3       |

Other weak spots found while auditing the tests:

- **Hand-kept code list.** `apps/web/src/i18n/index.test.ts` › "translates every API problem
  code" lists 34 codes but misses 16 user-facing ones from v0.3 (`seller_mode_required`,
  `nickname_taken`, `picture_too_large`, …). The dictionary has them all today, but the test
  would not catch a missing one (see TC-WEB-006).
- **Assertions weaker than the test name.** `questions.int.test.ts` › "rejects contact details,
  own listings and unknown listings" does not assert the status of `cannot_ask_own_listing`
  (409). "lets only the seller answer, once…" names "newest first" but does not assert order.
  `seller-listings.int.test.ts` › "needs seller mode and a verified email" checks seller mode
  and the session only (the verified e-mail is checked on seller mode, TC-IDN-022).
- **Threshold boundaries.** Installments are checked at 1,299,900, 259,900, 64,900 and 24,900
  COP, not at the tier limits (60,000, 200,000, 1,000,000). Free shipping is checked at the exact
  threshold (79,900) only in unit tests (TC-CAT-011, TC-CRT-012, TC-ORD-041).
- **Integration data stays in `mercado_test`.** Global setup truncates at the start of a run, not
  at the end. In the old single-job CI, E2E ran on the same database after the integration tests
  (fixed by separate jobs, see [`ci.md`](ci.md)).
- **E2E data drift locally.** `purchase.spec.ts` and `cart.spec.ts` lower the stock of "Funda
  antigolpes" and "Juego de sartenes" on every run, `selling.spec.ts` adds a closed listing and
  `questions.spec.ts` adds answered questions to the demo listing. `seed:demo` keeps stock and
  sales, so after many local runs use `pnpm db:reset`.
- **The web pages of v0.4 have one journey each.** The cart, checkout and pending-payment
  screens are covered by TC-ORD-038 and TC-CRT-019 only; error states (a cart that needs review,
  an expired checkout, installments refused) are checked in the API but not in the browser.
