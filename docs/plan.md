# Plan and estimates (MVP)

**Decided 2026-12-02:** scope is the **MVP only** (Phase 0 + modules 1–13). Team: one developer +
Claude Code. Cost is measured in **Claude token spend** (developer time is not costed).
v1/v2 features are listed in [module-research.md](module-research.md#backlog-modules-out-of-mvp-scope) as backlog.

## Cost model

- Prices per million tokens (Nov 2026): **Opus 5.5** $4 input / $20 output / $0.20 cache read;
  **Sonnet 5.5** $2 / $10 / $0.10. Cache writes assumed at 1.25 × input price.
- **One hour of active Claude Code work ≈ 3.8 M tokens**: 3.2 M cache reads, 0.25 M uncached input,
  0.25 M cache writes, 0.1 M output.
  - Opus 5.5 ≈ $0.64 + $1.00 + $1.25 + $2.00 ≈ **$5/h**
  - Sonnet 5.5 ≈ **$2.45/h**
  - **Mixed** (30 % Opus for domain-heavy work, 70 % Sonnet for CRUD/UI/tests) ≈ **$3.20/h**
- Uncertainty ±50 %. Context size, retries and subagents move the number the most.
- On a Claude subscription (Pro/Max) the marginal cost is the subscription; these figures are the
  API-price equivalent.

## Phases

| #   | Part                                                                                                                        | Hours   | M tokens   | Opus $     | Sonnet $ | Mixed $  | Status  |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- | ---------- | -------- | -------- | ------- |
| 0   | Foundations: monorepo, Nest/Next, Prisma, auth base, Money, outbox + event bus, pg-boss, simulated clock, Mailpit, CI, lint | 30      | 114        | 150        | 74       | 96       | ✅ done |
| 1   | Identity & account: verification, profile, nickname, addresses, seller mode, roles                                          | 16      | 61         | 80         | 39       | 51       |         |
| 2   | Catalog: category tree, attributes, variations, seeds                                                                       | 14      | 53         | 70         | 34       | 45       |         |
| 3   | Listings: wizard, images (sharp), states, FeeRule, quick edit                                                               | 26      | 99         | 130        | 64       | 83       |         |
| 4   | Search: Meilisearch + FTS fallback, facets, sort, pagination, autocomplete                                                  | 20      | 76         | 100        | 49       | 64       |         |
| 5   | Home and product page (gallery, installments, delivery estimate, seller box)                                                | 20      | 76         | 100        | 49       | 64       |         |
| 6   | Cart & checkout (multi-seller, packs, stock reservation, idempotency)                                                       | 24      | 91         | 120        | 59       | 77       |         |
| 7   | Payments: fake PSP, HMAC webhooks, installments, wallet, ledger, delayed release, full refund                               | 30      | 114        | 150        | 74       | 96       |         |
| 8   | Shipping: postcode zones, FakeCarrier, PDF label, tracking, handling deadline                                               | 20      | 76         | 100        | 49       | 64       |         |
| 9   | Orders (purchases, sales, cancellations) and post-sale messaging                                                            | 20      | 76         | 100        | 49       | 64       |         |
| 10  | Questions & answers with regex moderation                                                                                   | 8       | 30         | 40         | 20       | 26       |         |
| 11  | Notifications: in-app over SSE + React Email templates                                                                      | 12      | 46         | 60         | 29       | 38       |         |
| 12  | Backoffice: users, categories, moderation, settings, simulation tools                                                       | 18      | 68         | 90         | 44       | 58       |         |
| 13  | MVP QA: Playwright buy/sell journeys, hardening                                                                             | 16      | 61         | 80         | 39       | 51       |         |
|     | **MVP total**                                                                                                               | **274** | **~1,040** | **$1,370** | **$671** | **$877** |         |

Calendar (one developer): ~14 weeks at 20 h/week, ~7 weeks at 40 h/week.

### Keeping cost down

- Sonnet 5.5 for CRUD, UI and tests; Opus for domain-critical work (payments, ledger, stock, checkout).
- One focused session per module; `/clear` between modules; `CLAUDE.md` holds the conventions.
- Generate code from OpenAPI/Prisma instead of asking the model to write boilerplate.
- Avoid subagents/workflows except for research or review.
- Record actual spend per phase (`/cost`) and recalibrate the $/h figure.

## Milestones and acceptance criteria

- **Phase 0 (done):** `pnpm install && pnpm bootstrap && pnpm dev` starts everything natively;
  `pnpm lint typecheck test build` are green; `/api/health` is 200; `/docs` serves OpenAPI; a test
  email arrives in Mailpit; clock advance → outbox → pg-boss → handler works; sign-up/sign-in/`/me`
  works; Playwright smoke test passes.
- **MVP:** a Playwright journey passes. A seller publishes a listing. A buyer searches, filters,
  opens the product, asks a question and adds items from two sellers to the cart. The buyer pays,
  covering APRO approved, CONT pending then approved, and OTHE rejected with a retry. The shipment
  advances to delivered with the accelerated clock. The seller's funds are released according to
  the ledger, and in-app and email notifications arrive.

## Phase 0 deliverables (what exists now)

- Monorepo (`apps/web`, `apps/api`, `apps/fake-psp`, `packages/{config,contracts,db,money}`, `e2e`).
- API shared infrastructure: Zod-validated env, Prisma service, simulated clock, transactional
  outbox + relay, pg-boss event bus with idempotent handlers, mailer port (SMTP/memory), RFC 9457
  filter, Zod pipe + OpenAPI helpers, request ids, pino logging, Helmet.
- Identity base: Better Auth (email/password, sessions, roles), `SessionGuard`, `@Roles`, `GET /api/v1/me`.
- System module: `/api/health`, simulated clock endpoints, test email, reference event handler.
- Web: Next.js 16 + Tailwind v4 + shadcn/ui base, site header, status home page, `/api` proxy.
- Fake PSP skeleton with test-cardholder outcomes.
- Scripts: `bootstrap`, `tools:install`, `services`; optional docker-compose; GitHub Actions CI.
- Tests: 36 unit/integration tests + 2 Playwright smoke tests.

## Next step

Module 1 (identity & account): enable email verification, profile and nickname, addresses,
seller-mode activation, sign-in/up pages, typed API client generated from OpenAPI.
