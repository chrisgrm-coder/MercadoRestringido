// Vitest reporter: writes test-results/junit.xml in each package. Unlike the built-in `junit`
// reporter it includes what each test validates (`meta.validates`) and the file and line of
// every failure. Usage: vitest run --reporter=default --reporter=<path to this file>
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const REPO = fileURLToPath(new URL('../..', import.meta.url));

const repoPath = (file) => relative(REPO, file).replaceAll('\\', '/');
const escape = (text) =>
  stripVTControlCharacters(String(text))
    // Characters that XML 1.0 does not allow, even escaped.
    // eslint-disable-next-line no-control-regex
    .replaceAll(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\n', '&#10;');
const attributes = (values) =>
  Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${escape(value)}"`)
    .join('');

/** Where an error happened: the line in the test file if it is in the stack, else the top frame. */
function placeOf(error, testFile) {
  const frames = (error.stacks ?? []).map((frame) => ({ ...frame, file: repoPath(frame.file) }));
  return frames.find((frame) => frame.file === testFile) ?? frames[0];
}

function problem(tag, error, testFile) {
  const place = placeOf(error, testFile);
  const message = error.message ?? String(error);
  const details = [
    `${error.name ?? 'Error'}: ${message}`,
    error.diff,
    ...(error.stacks ?? []).map((f) => `    at ${repoPath(f.file)}:${f.line}:${f.column}`),
  ];
  return (
    `<${tag}${attributes({ message, type: error.name, file: place?.file ?? testFile, line: place?.line })}>` +
    `${escape(details.filter(Boolean).join('\n'))}</${tag}>`
  );
}

const testcase = (values, children) =>
  `    <testcase${attributes(values)}>${children.join('')}</testcase>`;

const describes = (validates) =>
  `<properties><property${attributes({ name: 'validates', value: validates })}/></properties>`;
const SETUP = 'La preparación y la limpieza de este grupo de pruebas terminan sin errores.';

export default class JUnitWithDescriptionsReporter {
  onInit(vitest) {
    this.output = join(vitest.config.root, 'test-results/junit.xml');
  }

  onTestRunEnd(testModules, unhandledErrors) {
    const suites = testModules.map((module) => {
      const file = repoPath(module.moduleId);
      const base = { classname: file, file };
      const cases = [];
      let failures = 0;
      let errors = 0;
      let skipped = 0;
      let seconds = 0;

      // Failed imports and beforeAll/afterAll hooks: their tests only show up as skipped.
      for (const owner of [module, ...module.children.allSuites()]) {
        for (const error of owner.errors()) {
          errors++;
          const name = `${owner === module ? file : owner.fullName} (setup or teardown)`;
          const children = [describes(SETUP), problem('error', error, file)];
          cases.push(testcase({ ...base, name, time: 0 }, children));
        }
      }

      for (const test of module.children.allTests()) {
        const result = test.result();
        const diagnostic = test.diagnostic();
        const time = (diagnostic?.duration ?? 0) / 1000;
        seconds += time;
        const { validates } = test.meta();
        const children = validates ? [describes(validates)] : [];
        if (result.state === 'failed') {
          failures++;
          const list = result.errors?.length ? result.errors : [{ message: 'Failed' }];
          children.push(...list.map((error) => problem('failure', error, file)));
        } else if (result.state !== 'passed') {
          skipped++;
          children.push('<skipped/>');
        } else if (diagnostic?.flaky) {
          children.push(
            ...(result.errors ?? []).map((error) => problem('flakyFailure', error, file)),
          );
        }
        cases.push(testcase({ ...base, name: test.fullName, time: time.toFixed(4) }, children));
      }

      const totals = { tests: cases.length, failures, errors, skipped, time: seconds.toFixed(4) };
      return `  <testsuite${attributes({ name: file, ...totals })}>\n${cases.join('\n')}\n  </testsuite>`;
    });

    if (unhandledErrors.length > 0) {
      const name = 'Unhandled errors';
      const cases = unhandledErrors.map((error) => {
        const file = placeOf(error)?.file;
        return testcase({ classname: name, file, name, time: 0 }, [problem('error', error, file)]);
      });
      const totals = { tests: cases.length, failures: 0, errors: cases.length, skipped: 0 };
      suites.push(
        `  <testsuite${attributes({ name, ...totals })}>\n${cases.join('\n')}\n  </testsuite>`,
      );
    }

    mkdirSync(dirname(this.output), { recursive: true });
    writeFileSync(
      this.output,
      `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="vitest">\n${suites.join('\n')}\n</testsuites>\n`,
    );
  }
}
