// Builds the report of a finished run from its JUnit files. Usage:
//   node scripts/test-report/report.mjs vitest|e2e
// Writes <suite>.html to test-results/, prints the report (or, on GitHub Actions, appends it to
// the job summary) and annotates flaky tests. Failures are annotated by the Vitest and Playwright
// GitHub reporters. Never fails the job: the test step already does.
import { appendFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readReport } from './junit.mjs';
import { buildReport, toConsole, toHtml, toMarkdown } from './render.mjs';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const hasTests = (folder) =>
  existsSync(join(ROOT, folder, 'src')) &&
  readdirSync(join(ROOT, folder, 'src'), { recursive: true }).some((f) => f.endsWith('.test.ts'));

const SUITES = {
  vitest: {
    title: 'Pruebas unitarias y de integración',
    // Every package with Vitest tests, so one that crashes shows up as missing.
    files: () =>
      ['apps', 'packages']
        .flatMap((group) => readdirSync(join(ROOT, group)).map((name) => `${group}/${name}`))
        .filter((folder) => existsSync(join(ROOT, folder, 'vitest.config.ts')) && hasTests(folder))
        .map((folder) => `${folder}/test-results/junit.xml`),
  },
  e2e: { title: 'Pruebas E2E (Playwright)', files: () => ['e2e/test-results/junit.xml'] },
};

export const reportFiles = (suite) => SUITES[suite].files();

export function report(suite) {
  const tests = [];
  const missing = [];
  for (const file of reportFiles(suite)) {
    if (existsSync(join(ROOT, file))) tests.push(...readReport(join(ROOT, file)));
    else missing.push(file);
  }
  const result = buildReport(SUITES[suite].title, tests, missing);

  mkdirSync(join(ROOT, 'test-results'), { recursive: true });
  writeFileSync(join(ROOT, 'test-results', `${suite}.html`), toHtml(result));

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, toMarkdown(result));
  } else {
    console.log(toConsole(result));
    console.log(`HTML: test-results/${suite}.html`);
  }
  if (process.env.GITHUB_ACTIONS === 'true') {
    const escape = (text) =>
      text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    for (const test of result.flaky)
      console.log(
        `::warning file=${test.file}${test.errors[0]?.line ? `,line=${test.errors[0].line}` : ''},title=Flaky test::${escape(`${test.name} failed, then passed on retry`)}`,
      );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const suite = process.argv[2];
  if (!Object.hasOwn(SUITES, suite ?? '')) {
    console.error(`Usage: node scripts/test-report/report.mjs ${Object.keys(SUITES).join('|')}`);
    process.exit(2);
  }
  report(suite);
}
