# Known issues

Bugs and suspected bugs that are not fixed yet. Each entry says what was seen, what is known,
and what to capture next time, so the next occurrence moves it forward. Close an entry by
moving it to "Closed" with the commit that fixed it or the reason it was not a bug.

## Open

### KI-001 — E2E suite: several specs fail on one run, then pass

- **Status:** open, not reproduced. Seen once, on 2026-12-07.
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
