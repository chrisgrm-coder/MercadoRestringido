# CI pipeline

The pipeline is one GitHub Actions workflow, [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).
It runs every check from [`README.md`](README.md#test-suites) on GitHub-hosted runners, with
local services only (PostgreSQL and Meilisearch containers). Nothing needs an account or a paid
service.

## Triggers, permissions and concurrency

| Setting              | Value                              | Why                                                                               |
| -------------------- | ---------------------------------- | --------------------------------------------------------------------------------- |
| `push`               | `main`, `master`                   | Every merge is checked in full.                                                   |
| `pull_request`       | any target branch                  | Every pull request.                                                               |
| `workflow_dispatch`  | manual                             | Re-run on demand from the Actions tab (any branch).                               |
| `permissions`        | `contents: read`                   | Least privilege: no job writes to the repository.                                 |
| `concurrency.group`  | `ci-<workflow>-<PR number or ref>` | One run per pull request or branch.                                               |
| `cancel-in-progress` | only for `pull_request`            | A new push to a PR cancels the old run; pushes to `main` never cancel each other. |

## Workflow-level environment

| Variable                                              | Value                                                              | Notes                                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `DATABASE_URL`                                        | `…/mercado_test` (the `e2e` job overrides it with `…/mercado_e2e`) | Prisma needs it even to generate the client (`build`, `typecheck`).               |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`               | CI-only values                                                     | Required by the API env schema (`apps/api/src/config/env.ts`). Not a real secret. |
| `TURBO_TELEMETRY_DISABLED`, `NEXT_TELEMETRY_DISABLED` | `1`                                                                | No telemetry calls from CI.                                                       |

**Turborepo strict env mode.** Tasks started through `turbo run` only see the variables in
`globalEnv` of [`turbo.json`](../../turbo.json) (`NODE_ENV`, `DATABASE_URL`, `API_URL`) plus
Turborepo's built-in pass-through list (`PATH`, `HOME`, `GITHUB_*`, `RUNNER_*`, `NEXT_*`,
`TURBO_*`, …). So `BETTER_AUTH_SECRET` or `MEILI_*` set in the workflow do **not** reach
`turbo run test`; the API's Vitest config sets its own values
([`apps/api/vitest.config.ts`](../../apps/api/vitest.config.ts)). Processes started without
Turborepo (Prisma, seeds, the servers Playwright starts) see the whole job environment. If a
task starts to need a new variable, add it to `globalEnv` (or the task's `env`) in `turbo.json`.

There is no `.env` file on CI. `.env` is a Turborepo global dependency, and the API and Prisma
load it only if it exists.

## Jobs

`static`, `test` and `e2e` start in parallel. `ci-result` waits for all three.

```text
static ─┐
test ───┼─► ci-result   (the one required status check)
e2e ────┘
```

All jobs use `ubuntu-latest`, `pnpm/action-setup` (pnpm version from `packageManager` in
`package.json`), `actions/setup-node` with `node-version-file: .nvmrc` and the pnpm store cache,
then `pnpm install --frozen-lockfile`.

### `static`

**Format, lint, typecheck, commits** · timeout 15 min · no services.

| Step                           | Command                                                            |
| ------------------------------ | ------------------------------------------------------------------ |
| Formatting                     | `pnpm format:check` (`prettier --check .`)                         |
| Lint                           | `pnpm lint` (`turbo run lint`, builds dependencies first)          |
| Typecheck                      | `pnpm typecheck` (`turbo run typecheck`)                           |
| Conventional Commits (PR only) | `pnpm exec commitlint --from <base sha> --to <head sha> --verbose` |

The checkout uses `fetch-depth: 0` so commitlint can read every commit of the pull request. The
rules are `@commitlint/config-conventional` ([`commitlint.config.mjs`](../../commitlint.config.mjs)),
the same as the local `commit-msg` hook. Merge commits are ignored by commitlint's defaults.

### `test`

**Unit and integration tests** · timeout 20 min.

- **Services:** `postgres:18` with database `mercado_test`; `getmeili/meilisearch:v1.59.0`
  (same version as `scripts/tools.mjs`), no master key, development mode.
- **Steps:**
  1. Wait for `http://localhost:7700/health` (curl with retries).
  2. `pnpm --filter @mr/db exec prisma migrate deploy` on `mercado_test`. The API's Vitest global
     setup migrates again and truncates every table; the explicit step fails fast with a clear
     log if a migration is broken.
  3. `pnpm exec turbo run test --continue -- --reporter=default --reporter=github-actions
--reporter=../../scripts/test-report/vitest-junit-reporter.mjs`. Arguments after `--` reach only
     the `test` tasks (all of them `vitest run`), not their `^build` dependencies. `--continue`
     runs every package even if one fails, so one run shows every failure.
- **Meilisearch contract:** with the service up, the `with Meilisearch running` block of
  `apps/api/test/search-index.int.test.ts` runs instead of being skipped (TC-SRC-040).
- **Reports:**
  - The Vitest `github-actions` reporter annotates failures. Its own job summary only has
    totals, so the step turns it off with an empty `GITHUB_STEP_SUMMARY`.
  - `node scripts/test-report/report.mjs vitest` writes the [job summary](#test-report-scripts).
  - Artifact **`vitest-report`**: `test-results/vitest.html` (open it in a browser) and the
    `junit.xml` of every package, kept 14 days.

### `e2e`

**End-to-end tests (Playwright)** · timeout 30 min (Playwright step: 20 min).

- **Services:** `postgres:18` with **its own database `mercado_e2e`**, and Meilisearch
  `v1.59.0`. The jobs run on separate runners, so integration test data can never leak into the
  E2E data (in the old single-job pipeline E2E ran on `mercado_test` after the integration
  tests).
- **Job env:** `DATABASE_URL=…/mercado_e2e`, `SEARCH_BACKEND=meilisearch`,
  `MEILI_URL=http://localhost:7700`, `MAIL_TRANSPORT=memory` (tests read mail from
  `/api/v1/system/mail`), `ENABLE_DEV_TOOLS=true`.
- **Steps:**
  1. Resolve the Playwright version (`pnpm exec playwright --version`) and restore
     `~/.cache/ms-playwright` keyed by it. On a miss: `playwright install --with-deps chromium`;
     on a hit: `playwright install-deps chromium` (system libraries are not cached).
  2. Restore `apps/web/.next/cache` (key: lockfile + web sources).
  3. `pnpm build`: E2E runs the production builds (`node dist/main.js`, `next start`).
  4. Wait for Meilisearch, then prepare the database like `pnpm bootstrap` does:
     `prisma migrate deploy`, `pnpm --filter @mr/db seed`, `pnpm --filter @mr/api seed:demo`.
     The API rebuilds the search index from the catalog when it starts.
  5. `pnpm exec playwright test --workers=1 --add-reporter=junit` in `e2e/`. Playwright starts
     the API, the fake PSP and the web app (`webServer` in `e2e/playwright.config.ts`;
     `reuseExistingServer` is off on CI). Config on CI: `forbidOnly`, `retries: 1`, reporters
     `github` and `html`, `trace: retain-on-failure`.
  6. `node scripts/test-report/report.mjs e2e`.
- **Why one worker:** specs share the demo data and some of them change it (orders lower
  stock, questions get answered). See [KI-001](#flaky-e2e-ki-001).
- **Reports and artifacts** (always uploaded, also after failures; kept 14 days):

  | Name / place              | Contents                                                                                                                                            |
  | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Annotations               | `github` reporter: one per failed test, on the spec line.                                                                                           |
  | Job summary               | `report.mjs e2e`: totals, failures with error and `file:line`, flaky tests (also a warning annotation each), and every test with what it validates. |
  | `playwright-report`       | HTML report (`e2e/playwright-report`). Open with `pnpm --filter @mr/e2e exec playwright show-report <folder>`.                                      |
  | `playwright-test-results` | `e2e/test-results`: traces, screenshots and `junit.xml`. Open a trace with `pnpm --filter @mr/e2e exec playwright show-trace <trace.zip>`.          |

### `ci-result`

**CI result** · runs with `if: always()` after `static`, `test` and `e2e`, and fails unless all
three are `success` (a skipped or cancelled job also fails it). Make this the only required
status check in branch protection, so adding or renaming jobs does not need a settings change.

## Test report scripts

`scripts/test-report/` turns the JUnit files of a run into one report, in Spanish, grouped by
business module. No dependencies. How to read the results: [`results.md`](results.md).

| File                        | Role                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vitest-junit-reporter.mjs` | Vitest reporter. Writes `test-results/junit.xml` per package with what each test validates and the file and line of each failure.                 |
| `report.mjs vitest\|e2e`    | Reads the JUnit files, writes `test-results/<suite>.html` and the job summary (or prints the report when not on CI), and warns about flaky tests. |
| `run.mjs`                   | `pnpm test:report [--e2e]`: runs the tests, then the report.                                                                                      |
| `modules.mjs`               | Maps test files to modules. **Add new `apps/api/test/*.int.test.ts` files here**; an unknown file gets a group of its own.                        |

- A test is failed, skipped, **flaky** (failed, then passed on retry) or passed.
- A `beforeAll` or import that fails is reported as a failure of its own, because its tests only
  show up as skipped.
- A package with tests but no report is listed as missing: it crashed or never started.
- The report never fails the job: the test step already does.

Flaky E2E tests only appear because the Playwright step sets
`PLAYWRIGHT_JUNIT_INCLUDE_RETRIES=true`.

## Flaky E2E (KI-001)

Known issue **KI-001** ([`docs/known-issues.md`](../known-issues.md)): local runs of the full
E2E suite against `pnpm dev`, with several workers, failed up to 4 tests at a time with
assertion timeouts (`toHaveURL`, `toBeVisible`, `toHaveCount`) in `purchase.spec.ts`,
`product.spec.ts`, `search.spec.ts` and `selling.spec.ts`; reruns passed. Seen three times in
December 2026, never in CI. **Cause found:** `next dev` under parallel load (8 workers): clicks
on pages that are not hydrated yet are lost, even on routes already compiled. With
`--workers=1` against `pnpm dev`, or with `next start` and 8 workers, the suite passed every
time. CI runs the production build with one worker, so it should not hit it. The issue stays
open by choice (no fix planned now).

`retries: 1` on CI could hide it: a test that times out once and passes on retry leaves the job
green. The pipeline keeps it visible instead of hiding it:

- the JUnit report includes retries, and the job summary lists every **flaky** test with a
  warning annotation;
- traces of the failed attempt are kept (`retain-on-failure`) and uploaded in
  `playwright-test-results` even when the job passes;
- `--workers=1` on CI removes the parallel-load and shared-data hypotheses for CI runs.

When a flaky warning appears: download `playwright-test-results` and `playwright-report`
**before re-running** locally (every local run deletes
`e2e/test-results`), open the trace, and add what you found to KI-001.

## Reproduce each job locally

Commands for Git Bash from the repository root. They assume `pnpm install` and `pnpm bootstrap`
were run (PostgreSQL on 5432 with `mercado_dev` and `mercado_test`). To run without a local
`.env`, as CI does, rename it for the session.

**`static`**

```bash
pnpm format:check && pnpm lint && pnpm typecheck
pnpm exec commitlint --from origin/main --to HEAD --verbose
```

**`test`** (needs PostgreSQL; Meilisearch from `pnpm services` or `pnpm dev` for the contract
block)

```bash
pnpm --filter @mr/db exec prisma migrate deploy   # with DATABASE_URL=…/mercado_test
pnpm test:report   # runs the tests and prints the same report as the job summary
```

**`e2e`** (stop `pnpm dev` first, or Playwright reuses its servers and reads Mailpit; services
such as PostgreSQL and Meilisearch stay up). A separate `mercado_e2e` database, as on CI, keeps
your dev data intact:

```bash
psql -U postgres -c 'CREATE DATABASE mercado_e2e'      # once
export DATABASE_URL=postgresql://postgres:postgres@localhost:5432/mercado_e2e
export MAIL_TRANSPORT=memory ENABLE_DEV_TOOLS=true SEARCH_BACKEND=meilisearch
pnpm build
pnpm --filter @mr/db exec prisma migrate deploy
pnpm --filter @mr/db seed && pnpm --filter @mr/api seed:demo
cd e2e
CI=1 PLAYWRIGHT_JUNIT_OUTPUT_FILE=test-results/junit.xml PLAYWRIGHT_JUNIT_INCLUDE_RETRIES=true \
  pnpm exec playwright test --workers=1 --add-reporter=junit
cd .. && node scripts/test-report/report.mjs e2e
```

`CI=1` turns on the CI settings of the Playwright config (`retries: 1`, `forbidOnly`, no server
reuse). Leave it out to reuse running servers. To replay a whole run on Linux containers, a
GitHub Actions runner emulator such as `act` works too, but it is not needed.

**Workflow syntax.** `actionlint` is not part of the toolchain. To lint the workflow, run it
from its container (no account needed): `docker run --rm -v "$PWD:/repo" -w /repo
rhysd/actionlint:latest`.

## Proposals

Not implemented; each one needs a decision.

1. **Lint the workflow in CI.** Add an `actionlint` step to `static` (Docker image or the
   release binary), so a broken expression fails the pull request instead of the first run.
2. **Keep the API and web logs of E2E runs.** `webServer` ignores server stdout by default. On
   CI, set `stdout: 'pipe'` or write the logs to `e2e/test-results/` so they are uploaded with
   the traces, as evidence for the next flaky failure.
3. **Hunt flakiness on a schedule.** A nightly `schedule` run with `--repeat-each=3` and
   `--retries=0` (and one run with the default workers) would show new flakiness without
   slowing pull requests.
4. **Fail on new flakiness:** add `--fail-on-flaky-tests` to the Playwright step, so a retry
   that passes still fails the job. KI-001 only affects `next dev`, which CI does not use.
5. **Isolate E2E data per spec** (unique users and listings per run), then drop `--workers=1`
   and consider `--shard` when the suite grows.
6. **Cache Turborepo outputs** with `actions/cache` on `.turbo/cache` (local cache, no remote
   cache account). `static`, `test` and `e2e` each build the packages today.
7. **Coverage report.** `vitest run --coverage` (v8 provider, local) uploaded as an artifact
   and summarised in the job summary; no external coverage service.
8. **Pin actions to commit SHAs** and let Dependabot (built into GitHub) update them and the
   Docker images.
9. **Gate E2E on `static`** (`needs: static`) to save runner minutes when formatting or types
   fail, at the cost of a slower signal on green runs.
10. **Clean the integration database at the end** of a run as well as at the start
    (`globalSetup` teardown), so a local `mercado_test` does not keep test users and listings.
