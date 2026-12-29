# Architecture

## Goals and constraints

- Web application only; everything runs on **one machine** (developed on Windows 11).
- **No paid or external services.** Payments, shipping, email, search and storage are local.
- A learning exercise done "the professional way": explicit boundaries, tests, CI, ADRs.

## Overview

```
Browser ──▶ apps/web (Next.js :3000) ──/api/* rewrite──▶ apps/api (NestJS :4000) ──▶ PostgreSQL :5432
                                                              │   ├─ schemas per module
                                                              │   └─ pgboss (jobs)
                                                              ├──▶ Meilisearch :7700
                                                              ├──▶ Mailpit SMTP :1025 (UI :8025)
                                                              └──▶ apps/fake-psp :4100 ──signed webhooks──▶ apps/api
```

- **Same-origin API:** the browser only talks to `:3000`; Next rewrites `/api/*` to the API, so
  session cookies are first-party and CORS is unnecessary.
- **Modular monolith** (ADR 0001): one deployable API, internally split into bounded contexts.

## Bounded contexts (apps/api/src/modules)

| Module              | Responsibility                                         | Phase                |
| ------------------- | ------------------------------------------------------ | -------------------- |
| `system`            | health, simulation tools (clock, test email)           | 0 ✅                 |
| `identity`          | users, sessions, roles, addresses, seller mode         | 0 (auth base) ✅ / 1 |
| `catalog`           | category tree, attributes                              | 2                    |
| `listings`          | items, variations, pictures, fees, inventory           | 3                    |
| `search`            | Meilisearch projection, facets, autocomplete           | 4                    |
| `cart` / `ordering` | cart, checkout, packs, orders                          | 6, 9                 |
| `payments`          | charges, pending payments, webhooks, refunds (PSP)     | 7                    |
| `wallet`            | seller money: double-entry ledger, balances (ADR 0007) | 7                    |
| `shipping`          | zones, packages, PDF label, simulated carrier          | 8                    |
| `qa`                | questions and answers                                  | 10                   |
| `messaging`         | buyer–seller messages per pack, masked contact details | 9                    |
| `notifications`     | in-app (SSE) and email                                 | 11                   |
| `backoffice`        | moderation, settings, simulation controls              | 12                   |

Module layout: `domain/` (entities, value objects, rules, events) · `application/` (use cases,
event handlers) · `infrastructure/` (Prisma repositories, adapters) · `http/` (controllers, guards)
· `index.ts` (public API). ESLint forbids importing another module's internals.

## Data

- PostgreSQL 18, Prisma 7 with the `pg` driver adapter (ADR 0002).
- **One schema per module** (`identity`, `platform`, later `catalog`, `ordering`, …). No foreign
  keys across schemas; ids only.
- Money as `BIGINT` minor units with a currency column; the `Money` value object
  (`packages/money`) does arithmetic, half-even rounding and exact allocation.
- Timestamps are `timestamptz`, stored in UTC.

## Events and jobs (ADR 0004)

```
use case ──(one transaction)──▶ state change + platform.outbox_events row
OutboxRelay (every 500 ms, FOR UPDATE SKIP LOCKED) ──▶ pg-boss publish(type)
pg-boss queue per handler ──▶ EventBus.deliver: insert processed_events(handler, eventId) + handler(tx)
```

- At-least-once delivery, idempotent handlers ⇒ effectively exactly-once database effects.
- Each handler has its own queue with retries and backoff, so a failing handler retries alone.
- `RUN_WORKERS=false` lets an API process skip consuming (to split web and worker processes later).
- pg-boss also schedules cron jobs (stock reservation expiry, fund release, carrier simulation).
- Live updates to open pages: a handler calls `pg_notify` in its transaction; one `LISTEN`
  connection per API process forwards it to server-sent event streams (the notification bell).
  PostgreSQL delivers it only on commit, to every process.

## Simulated clock

`platform.sim_clock` stores an offset; `Clock.now() = real time + offset`. Business code injects
`Clock` and never calls `Date.now()`. `POST /api/v1/system/clock/advance` fast-forwards time and
emits `platform.clock_advanced`, which lets jobs process deadlines (dispatch deadline, payment
expiry, fund release) without waiting.

## API conventions

- REST under `/api/v1`, URI versioning; health at `/api/health`; OpenAPI at `/docs`
  (`/docs/openapi.json`), generated from Zod schemas via `z.toJSONSchema`.
- Errors: RFC 9457 `application/problem+json` with `type`, `title`, `status`, `detail`, `code`,
  `requestId`, `errors[]`.
- Every response carries `x-request-id`; logs (pino) include it; cookies and auth headers are redacted.
- Cursor pagination: `?cursor=&limit=` → `{ items, nextCursor }`.
- Idempotency: `Idempotency-Key` on checkout and payment POSTs (Module 6/7).

## Authentication and authorisation (ADR 0005)

Better Auth with email + password and database sessions (httpOnly cookie), mounted at
`/api/auth/*`. Roles (`buyer`, `seller`, `admin`, `moderator`) via its admin plugin.
`SessionGuard` + `@Roles()` protect routes; use cases also check resource ownership.

## External services, simulated (ADR 0006)

| Service      | Implementation                                                                                                                                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payments     | `apps/fake-psp` (separate process): preferences with Idempotency-Key, hosted checkout, test cardholders (APRO/CONT/OTHE/FUND/SECU/EXPI), installments, refunds, HMAC-SHA256 signed webhooks with retries and deliberate duplicates |
| Shipping     | `shipping` module: rates by zone between departments, PDF label drawn locally (`pdfkit`, `bwip-js`), carrier steps planned at dispatch and recorded by a pg-boss sweep as the simulated clock passes them                          |
| Email        | `Mailer` port → SMTP to Mailpit (`MAIL_TRANSPORT=memory` in tests)                                                                                                                                                                 |
| Search       | Meilisearch behind a `SearchIndex` port; PostgreSQL FTS fallback adapter                                                                                                                                                           |
| File storage | `ObjectStorage` port → local `storage/` folder; images processed with sharp                                                                                                                                                        |

## Sites and languages (i18n)

The storefront works like one of Mercado Libre's country sites. Today there is one site,
**Colombia**: Spanish (`es-CO`), COP, addresses stored with country `CO`.

- **Technical artifacts stay in English** (code, docs, API error `detail`, routes). Everything
  the shopper sees is in the site language.
- Web copy lives in `apps/web/src/i18n/dictionaries/<locale>.ts`. The `Dictionary` type is derived
  from `es-CO`, so a new language must provide every key. Use `getDictionary()`,
  `fill()`/`plural()` and `errorMessage()`; the UI maps problem `code`s to messages and
  never shows `detail`.
- Emails are rendered from `apps/api/src/shared/i18n/emails.ts` for `SITE_LOCALE`.
- Money is shown with `Money.format(locale, { hideZeroFraction: true })`, e.g. `$ 1.299.900`.
- Site settings: `SITE_CURRENCY`, `SITE_LOCALE`, `SITE_COUNTRY` (API env) and `SITES` in
  `apps/web/src/i18n/config.ts`.
- **Not built yet:** several sites at once. The plan is a `[site]` route segment detected in
  `proxy.ts`, a `siteId` on listings and orders, and per-site seeds and shipping rates.

## Testing strategy

| Level       | Tool                                      | Notes                                                                   |
| ----------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| Unit        | Vitest                                    | Domain rules, Money, state machines; no I/O                             |
| Integration | Vitest + real PostgreSQL (`mercado_test`) | Boots the real Nest app (`createApp`) and uses Fastify `inject`         |
| End-to-end  | Playwright                                | Starts API, fake PSP and web; drives Chromium                           |
| CI          | GitHub Actions                            | PostgreSQL service container; format, lint, typecheck, test, build, e2e |

## Security baseline

Password hashing by Better Auth; httpOnly SameSite cookies; Helmet headers; Zod validation of
every input; ownership checks (IDOR); output encoding and contact-data masking for user text;
upload validation by magic bytes + re-encoding (sharp); HMAC-verified webhooks with timestamp
window; rate limiting on auth/questions/messages; servers bound to `127.0.0.1`; dev tools disabled
unless `ENABLE_DEV_TOOLS=true`; secrets only in `.env` (git-ignored).

## Local environment

Native (default): PostgreSQL 18 Windows service + `.tools/` binaries for Meilisearch and Mailpit
(`pnpm bootstrap` downloads them). Optional: `infra/docker-compose.yml` with the same ports.

Hardware: 16 GB RAM recommended (8 GB minimum without Docker), 4+ cores, ~10 GB disk.

## Versions (pinned 2026-12-02)

Node 26 LTS · pnpm 12.25 · TypeScript 6.0 (TS 7 is not yet supported by typescript-eslint) ·
Next.js 16.5 · React 19.3 · Tailwind 4.3 · NestJS 12.6 · Fastify 5 · Prisma 7.10 (8.0 is RC) ·
PostgreSQL 18.7 · Better Auth 1.7 · pg-boss 12.40 · Zod 4.6 · Vitest 4.1 · Playwright 1.65 ·
ESLint 10 · Meilisearch 1.59 · Mailpit 1.34.
