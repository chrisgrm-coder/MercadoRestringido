# CLAUDE.md — working agreement for this repository

## Language

- The team talks in Spanish. **Technical artifacts are in English**: code, identifiers, comments,
  docs, ADRs, API error `detail`, route paths and test names.
- **Everything the shopper sees is in Spanish (es-CO, Colombia, "tú")**: UI, emails, user-facing
  error messages and seed content (products, categories). The site currency is COP.
- UI text lives in i18n dictionaries (`apps/web/src/i18n/dictionaries/`, API emails in
  `apps/api/src/shared/i18n/`), never hardcoded in components, so more countries/languages can be added.
  The UI maps problem `code`s to messages; it never shows the English `detail`.

## Scope

- MVP only (see docs/plan.md). Do not build v1/v2 backlog features unless asked.
- Everything runs locally and free. Never add a paid/SaaS dependency or a service that needs an account.
  External systems are simulated (fake PSP, fake carrier, Mailpit, local disk).

## Commands

- `pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm test:e2e` ·
  `pnpm test:report [--e2e]`
- After editing `packages/db/prisma/schema.prisma`: `pnpm db:migrate` (then `pnpm --filter @mr/db build`).
- Integration tests use the `mercado_test` database and in-memory email.

## Local site while working

- The site must be up for manual testing during the whole session. A SessionStart hook runs
  `scripts/site.mjs` (`pnpm dev` in the background, log in `.tools/site.log`); if it is down, run
  `pnpm site:start`. Check with `pnpm site:status`, and say so if it does not come up.
- Do not stop it unless the user asks, the task needs it (then start it again right after and say
  so) or the session ends. `/clear` is not a session end: leave it running.
- Stop it with `pnpm site:stop`. The SessionEnd hook does it on a real session end.

## Architecture rules (apps/api)

- Modular monolith: `src/modules/<context>/{domain,application,infrastructure,http}` + `index.ts`.
  Other code imports a module **only through its `index.ts`** (ESLint enforces it).
- One PostgreSQL schema per module; **no foreign keys across schemas**, reference by id.
- Cross-module communication: domain events. Append them with `OutboxService.append(tx, …)` inside the
  same Prisma transaction as the state change; subscribe with `EventBus.subscribe()` in `onModuleInit`.
  Handlers must be idempotent (the bus records processed events).
- Time: never `new Date()`/`Date.now()` in business logic; inject `Clock` (simulated clock).
- Money: `@mr/money` `Money` (bigint minor units). Never floats. Rates in basis points.
- Validation: Zod schemas live in `@mr/contracts`; use `ZodPipe` + `ApiZodBody`/`ApiZodQuery`.
- Errors: throw `DomainProblem(status, code, detail)` for business rules; responses are RFC 9457.
- Ownership checks ("is this yours?") in every use case, not only role guards.
- Auth is on demand: browsing is public; actions with consequences add `@RequireVerifiedEmail()`
  (403 `email_not_verified`). Never show a "verify your email" banner; ask at the step that needs it.
- Payment-like endpoints take an `Idempotency-Key` header; retries must never charge twice.
- Demo data lives in `apps/api/scripts/seed-demo.ts` (idempotent; keep it in step with new features).
- ESM with `nodenext`: relative imports end in `.js`.

## Web (apps/web)

- Browser code calls relative `/api/*` (proxied to the API). Server components use `src/lib/api.ts`.
- shadcn/ui-style components live in `src/components/ui`. Own palette; never copy real brand assets.

## Conventions

- PR titles and descriptions are in Spanish; the title follows the commit format.
- Conventional Commits (commitlint) **in Spanish**: the type stays in English (`feat`, `fix`, …) and
  so does the scope (module name); subject in lower case, present tense, header up to 100
  characters. Example: `feat(cart): agrega el panel de envío gratis`. Prettier formatting (lint-staged on commit).
- Tests next to code (`*.test.ts`); API integration tests in `apps/api/test`.
- Every test says what it validates, in Spanish and business language (`meta.validates`, or a
  `validates` annotation in Playwright). See docs/testing/results.md.
