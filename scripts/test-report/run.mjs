// `pnpm test:report [--e2e]`: runs the tests and prints the same report as CI. With --e2e it
// also runs Playwright (needs `pnpm build` and the demo data, like `pnpm test:e2e`).
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { report, reportFiles, ROOT } from './report.mjs';

// One command string: pnpm is a .cmd file on Windows, which needs a shell.
const run = (command, cwd = ROOT, env = {}) =>
  spawnSync(command, { cwd, shell: true, stdio: 'inherit', env: { ...process.env, ...env } })
    .status ?? 1;

let status = 0;
function suite(name, start) {
  // Never report the results of an earlier run.
  for (const file of reportFiles(name)) rmSync(join(ROOT, file), { force: true });
  status = start() || status;
  report(name);
}

// --force: a task replayed from Turborepo's cache would not write its JUnit file.
suite('vitest', () =>
  run(
    'pnpm exec turbo run test --force --continue --output-logs=errors-only -- ' +
      '--reporter=default --reporter=../../scripts/test-report/vitest-junit-reporter.mjs',
  ),
);

if (process.argv.includes('--e2e')) {
  suite('e2e', () =>
    run('pnpm exec playwright test --add-reporter=junit', join(ROOT, 'e2e'), {
      PLAYWRIGHT_JUNIT_OUTPUT_FILE: 'test-results/junit.xml',
      PLAYWRIGHT_JUNIT_INCLUDE_RETRIES: 'true',
    }),
  );
}

process.exit(status);
