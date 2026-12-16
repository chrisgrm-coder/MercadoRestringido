# Reading the test results

The report shows, per module, **what each test validates** (in Spanish), its result and its
duration. Failures come first, with the error and `file:line`.

## Locally

```bash
pnpm test:report          # unit and integration tests (needs PostgreSQL, like `pnpm test`)
pnpm test:report --e2e    # also Playwright (needs `pnpm build` and the demo data)
```

It prints the report and writes `test-results/vitest.html` and `test-results/e2e.html`. Without
Meilisearch running, its 10 contract tests are skipped.

## On GitHub, from the terminal

Needs the [GitHub CLI](https://cli.github.com) and `gh auth login` once.

```bash
gh run list --limit 10                  # recent runs and their <id>
gh run list --branch <branch>           # only one branch
gh run watch <id>                       # follow a run until it ends
gh run view <id>                        # jobs, annotations and artifacts
gh run view <id> --log-failed           # log of the failed steps only
gh run view <id> --web                  # open the run: the job summary is on this page
gh run download <id>                    # every artifact, one folder each
gh run download <id> -n vitest-report   # only one
gh workflow run ci.yml --ref <branch>   # start CI on a branch
```

`gh` cannot print the job summary. In the terminal, download `vitest-report` and open
`test-results/vitest.html`, which has the same content.

| Artifact                  | Contents                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `vitest-report`           | HTML report and JUnit files of the unit and integration tests                                 |
| `playwright-report`       | Playwright HTML report: `pnpm --filter @mr/e2e exec playwright show-report <absolute folder>` |
| `playwright-test-results` | Traces and screenshots of failed E2E tests, and their JUnit file                              |

## Describing a test

Names stay in English; the description is in Spanish, in business language, one sentence:

```ts
// Vitest
it(
  'refuses to oversell',
  { meta: { validates: 'No se pueden comprar más unidades…' } },
  async () => {},
);

// Playwright
test('…', { annotation: { type: 'validates', description: '…' } }, async ({ page }) => {});
```

- A timeout goes in the same object (`{ timeout: 60_000, meta: … }`): Vitest ignores it as a
  fourth argument.
- If the business rule is not clear, start the description with `TODO(negocio):` and say what must
  be confirmed. List them with `git grep "TODO(negocio)"`.
