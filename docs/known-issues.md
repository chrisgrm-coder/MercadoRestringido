# Known issues

Bugs and suspected bugs that are not fixed yet. Each entry says what was seen, what is known,
and what to capture next time, so the next occurrence moves it forward. Close an entry by
moving it to "Closed" with the commit that fixed it or the reason it was not a bug.

## Open

### KI-001 — E2E suite: several specs fail on one run, then pass

- **Status:** open, probable cause found (cold `next dev` compiles). Seen on 2026-12-07 and
  2026-12-09.
- **Where:** `pnpm test:e2e` against an already running `pnpm dev` (local, Windows, Chromium,
  several workers). Not seen in CI yet. CI retries failed tests once, which could hide it.
- **What happened:** the first full run after adding `e2e/tests/selling.spec.ts` failed 4 of 11
  tests, each with a different assertion timing out:
  - `purchase.spec.ts`: `toHaveURL`
  - `product.spec.ts`: `toBeVisible`
  - `search.spec.ts`: `toHaveCount`
  - `selling.spec.ts`: `toBeVisible`
- **What happened next:** the next run failed only `selling.spec.ts`. That failure was a real
  bug in the test: `getByRole('alert')` also matched Next's route announcer. It was fixed
  before the commit. After that, every full run passed:
  - 3 runs in a row;
  - 1 run right after touching the i18n dictionary, to invalidate every route's compiled
    page in `next dev`;
  - 1 run right after restarting the API.
- **Context of the failing run:**
  - The API had been rebuilt and restarted a few minutes before. In between, the new spec had
    run alone and passed.
  - The specs run in parallel, and `selling.spec.ts` publishes a Premium listing (indexed in
    the background) while `search.spec.ts` searches.
- **Hypotheses, none confirmed:**
  1. Cold compiles in `next dev` under parallel load.
  2. The listing that `selling.spec.ts` publishes changes another spec's search results or
     facets while it runs.
  3. Background work starting up after an API restart (outbox relay, pg-boss, search
     indexing).
- **Second occurrence, 2026-12-09** (v0.4 block B, artifacts kept outside the repository):
  - Right after restarting the whole `pnpm dev` stack, a full run failed 4 of 11 tests:
    `navigation.spec.ts`, `purchase.spec.ts`, `search.spec.ts` (`toHaveURL` to `/search`) and
    `questions.spec.ts` (`not.toHaveURL(/login/)` to `/account/questions`).
  - Every failure is the **first navigation to a route** not yet compiled by `next dev`, timing
    out at Playwright's 5 s default. The page snapshots show the previous page, nothing broken.
  - The next run, with nothing changed, passed 11 of 11.
  - So hypothesis 1 (cold compiles) is now very likely. Hypothesis 3 had a real part too: the
    event bus handled **one job every 2 s per queue** (pg-boss defaults), so a burst of stock
    movements delayed search indexing by tens of seconds. Fixed in v0.4 block B (batches of 20,
    and it keeps fetching while batches come back full).
  - Fix to try next: warm the routes before the specs (a Playwright `globalSetup` that requests
    `/`, `/search`, `/listing/…`, `/cart`, `/checkout`, `/account/*`), or run E2E against
    `next build && next start` as CI does.
- **Next time it happens:**
  1. Copy `e2e/test-results/` and `e2e/playwright-report/` somewhere else **before** running
     again. Each run deletes them, and they hold the traces:
     `pnpm exec playwright show-trace <trace.zip>`.
  2. Note what changed just before: web edits, an API restart, a reseed, another suite
     running against the same services.
  3. Run `pnpm exec playwright test --workers=1`. If it passes, the cause is parallel load or
     specs sharing data.

## Closed

None yet.
