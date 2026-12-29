# Known issues

Bugs and suspected bugs that are not fixed yet. Each entry says what was seen, what is known,
and what to capture next time, so the next occurrence moves it forward. Close an entry by
moving it to "Closed" with the commit that fixed it or the reason it was not a bug.

## Open

### KI-001 — E2E suite: several specs fail on one run, then pass

- **Status:** open, cause found (`next dev` under parallel load). Seen on 2026-12-07 and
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
- **Third occurrence, 2026-12-09** (KI-002 fix, artifacts kept outside the repository):
  - Against a running `pnpm dev` (`next dev`), right after editing the product page. Five full
    runs with the default 8 workers: 5, 1, 3, 1 and 0 failures. Every failure was on
    `/listing/…`: a click on "Comprar ahora", "Agregar al carrito" or "Preguntar" that did
    nothing within 5 s (the URL stayed on the product), or a heading not yet visible.
  - Two runs with `--workers=1` right after: 13 of 13 both times. The same suite had passed
    12 of 12 with 8 workers against `next start` (block E).
  - So the cause is `next dev` under parallel load: pages arrive before they are hydrated
    and clicks are lost. It is not cold compiles only, since it kept happening on warm routes.
  - It also exposed a real bug in `cart.spec.ts`: `getByRole('status')` matched the
    "Rendering..." indicator that `next dev` adds, too. Fixed by filtering on the text.
  - Until it is fixed: run E2E against `next build && next start` (stop `pnpm dev` first, then
    `pnpm build && pnpm test:e2e`), or with `--workers=1` against `pnpm dev`.
- **Fourth occurrence, 2026-12-28** (v0.5 block D, artifacts kept outside the repository):
  - With `--workers=1` against `pnpm dev`, `purchase.spec.ts` failed 2 runs of 7: after signing
    up at checkout the page ended on `/login?next=/checkout…` while the header showed the new
    user.
  - The trace showed a **real bug**, not load: the sign-in and sign-up form called
    `router.push(next)` and then `router.refresh()`, and the refresh cancelled the push (its
    request was aborted) and re-rendered the previous URL. The same pair was in signing out and
    in the checkout's "paid" step.
  - Fixed: those three places do a full load (`window.location.assign`), since the session or
    the cart changed and every server component must render again. 4 runs in a row passed
    14 of 14 afterwards.
- **Next time it happens:**
  1. Copy `e2e/test-results/` and `e2e/playwright-report/` somewhere else **before** running
     again. Each run deletes them, and they hold the traces:
     `pnpm exec playwright show-trace <trace.zip>`.
  2. Note what changed just before: web edits, an API restart, a reseed, another suite
     running against the same services.
  3. Run `pnpm exec playwright test --workers=1`. If it passes, the cause is parallel load or
     specs sharing data.

## Closed

### KI-003 — A charge whose answer is lost can outlive its purchase

- **Status:** closed 2026-12-16 (v0.5 block B). Found the same day by reading the code.
- **What happened:** the PSP charged the card but its answer never reached the API
  (`psp_unavailable`). If the buyer did not try again, the purchase expired and gave its stock
  back, while the PSP kept an approved payment that no order matched. Starting the checkout over
  had the same effect, and charged again.
- **Fix:** such a purchase never expires blindly. Every minute, and before replacing it, the API
  asks the PSP for the payments of that purchase: charged → the purchase is paid; never received →
  it expires at its deadline; PSP down → it waits (TC-PAY-014 to TC-PAY-016).

### KI-004 — Cancelling and dispatching at the same time could refund a package that ships

- **Status:** closed 2026-12-16 (v0.5 block B). Found the same day by reading the code.
- **What happened:** the refund was asked to the PSP after checking that the package had not
  shipped, so dispatching in between left the buyer with the money and the package.
- **Fix:** cancelling first takes the item out of its package, under the lock that dispatching also
  needs, and only then refunds. If the PSP is down, the order waits in `pending_cancel` and the
  refund is finished by a sweep (TC-ORD-054, TC-WAL-012).

### KI-002 — Product page: a tall info column pushes the picture wide and overflows the page

- **Status:** closed 2026-12-09, fixed by the commit `fix(web): keep the product page inside its card`
  (same commit as this entry). Reported 2026-12-09.
- **Where:** product page `/listing/:id` on desktop (`lg`, ≥ 1024 px). Seen on "Camiseta básica
  Ruana Classic 12" (`/listing/00000000-0000-7000-8000-000000000175`): colour and size
  pickers, 3 pictures.
- **What happened:** the picture looks bigger than on other products, and the right column
  (title, price, installments, colours, sizes, "Comprar ahora", "Agregar al carrito", seller)
  spills past the white card and is cut off on the right. Measured in Chromium:

  | Viewport | Picture column (camiseta) | Info column right edge | Card right edge | Page width              |
  | -------- | ------------------------- | ---------------------- | --------------- | ----------------------- |
  | 1024 px  | 791 px (funda: 580)       | 1195                   | 1008            | 1195 (scrolls sideways) |
  | 1280 px  | 791 px (funda: 708)       | 1259                   | 1200            | 1280                    |
  | 1536 px  | 791 px (funda: 708)       | 1387                   | 1328            | 1536                    |

- **Not the picture:** every seed picture, the variation ones included, is an 800×800 SVG, and
  the gallery draws it with `max-w-full object-contain`.
- **Cause:** a loop between the grid row height and the gallery's square box.
  1. `app/listing/[id]/page.tsx` lays out the gallery and the info in
     `lg:grid-cols-[1fr_340px]`. A bare `1fr` is `minmax(auto, 1fr)`: the column never gets
     narrower than its content's minimum width.
  2. Grid items stretch to the row height, and the info column sets that height (723 px with
     the colour and size pickers).
  3. In `components/catalog/gallery.tsx` the picture box is `aspect-square flex-1` inside a
     row flexbox that also stretches, so a 723 px tall box asks for 723 px of width:
     723 + 56 (thumbnails) + 12 (gap) = **791 px**, whatever the viewport.
  4. The 340 px info column is pushed right by that much and overflows.

  Any product whose info column is taller than the room the picture would naturally get
  overflows: variations, long titles, a "Último disponible" line. The funda only fits by
  chance: at 1280 px its info column (640 px) is exactly as tall as its picture.

- **Proposed fix** (both checked by injecting the CSS in Chromium at 1024 and 1280 px: no
  overflow, the funda is unchanged):
  1. `page.tsx`: `lg:grid-cols-[minmax(0,1fr)_340px]`, so the picture column can always
     shrink.
  2. `gallery.tsx`: `self-start` on the gallery's root `div`, so it keeps its own height and the
     square box takes its size from the width, not from the info column.

  Regression check: `e2e/tests/layout.spec.ts` (at 1024 and 1280 px: no sideways scroll, the
  buy box inside the card, the picture narrower on the narrower screen). It failed on all four
  checks before the fix and passes after it.
