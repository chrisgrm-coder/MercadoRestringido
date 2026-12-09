// Summarises JUnit XML reports (Playwright or Vitest) for a GitHub Actions run.
// - Appends a Markdown table to $GITHUB_STEP_SUMMARY (stdout when it is not set).
// - Prints a warning annotation for every flaky test (failed, then passed on retry), so retries
//   never hide flakiness. Failures are already annotated by the test reporters.
// Never fails the job: the test step already does. No dependencies.
// Usage: node .github/workflows/scripts/junit-summary.mjs "<title>" <report.xml>...
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const [title = 'Test results', ...files] = process.argv.slice(2);

const decode = (text) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const attribute = (tag, name) => decode(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '');
const cell = (text) => text.replaceAll('|', '\\|');

const rows = [];
const failed = [];
const flaky = [];
const missing = [];

for (const file of files) {
  if (!existsSync(file)) {
    missing.push(file);
    continue;
  }
  // CDATA (test output, stack traces) is dropped first: a log line such as "<failure>" must
  // not change how a test is classified.
  const xml = readFileSync(file, 'utf8').replaceAll(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const root = /<testsuites\b[^>]*>/.exec(xml)?.[0] ?? /<testsuite\b[^>]*>/.exec(xml)?.[0] ?? '';
  const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  for (const match of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const [, attributes, body = ''] = match;
    const name = [attribute(attributes, 'classname'), attribute(attributes, 'name')]
      .filter(Boolean)
      .join(' › ');
    if (/<(failure|error)\b/.test(body)) {
      counts.failed++;
      failed.push(name);
    } else if (/<skipped\b/.test(body)) {
      counts.skipped++;
    } else if (/<flaky(Failure|Error)\b/.test(body)) {
      counts.flaky++;
      flaky.push(name);
    } else {
      counts.passed++;
    }
  }
  const seconds = Number(attribute(root, 'time') || 0);
  rows.push(
    `| \`${cell(file)}\` | ${counts.passed} | ${counts.failed} | ${counts.flaky} | ` +
      `${counts.skipped} | ${seconds.toFixed(1)} s |`,
  );
}

const status =
  failed.length > 0 || missing.length > 0
    ? 'failed'
    : flaky.length > 0
      ? 'passed with flaky tests'
      : 'passed';
const lines = [`### ${title}: ${status}`, ''];
if (rows.length > 0) {
  lines.push('| Report | Passed | Failed | Flaky | Skipped | Time |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  lines.push(...rows, '');
}
for (const file of missing) {
  lines.push(`- No report at \`${file}\`: the run did not start or crashed (see the step log).`);
}
if (failed.length > 0) lines.push('', '**Failed**', '', ...failed.map((n) => `- ${n}`));
if (flaky.length > 0) {
  lines.push('', '**Flaky** (failed, then passed on retry)', '', ...flaky.map((n) => `- ${n}`));
}
lines.push('');

const summary = lines.join('\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
else process.stdout.write(summary);

const escapeCommand = (text) =>
  text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
if (process.env.GITHUB_ACTIONS === 'true') {
  for (const name of flaky) {
    console.log(
      `::warning title=Flaky test::${escapeCommand(`${name} failed, then passed on retry`)}`,
    );
  }
}
