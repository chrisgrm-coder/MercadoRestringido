// Reads JUnit XML (our Vitest reporter and Playwright's) into plain objects. No dependencies.
import { readFileSync } from 'node:fs';

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (text) =>
  text.replaceAll(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (decimal) return String.fromCodePoint(Number(decimal));
    return ENTITIES[name] ?? whole;
  });

/** Minimal XML tree: enough for JUnit. CDATA is always text, never markup. */
export function parseXml(xml) {
  const root = { name: '', attributes: {}, children: [], text: '' };
  const stack = [root];
  const token =
    /<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/[^>]+>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const [whole, cdata, name, attributes, selfClosing, text] of xml.matchAll(token)) {
    const parent = stack.at(-1);
    if (cdata !== undefined) parent.text += cdata;
    else if (text !== undefined) parent.text += decode(text);
    else if (whole.startsWith('</')) stack.pop();
    else if (name) {
      const node = { name, attributes: {}, children: [], text: '' };
      for (const [, key, a, b] of attributes.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        node.attributes[key] = decode(a ?? b);
      parent.children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  return root;
}

const find = (node, name) => node.children.filter((child) => child.name === name);

/** Playwright does not write file or line: take them from the stack, else from the header. */
function playwrightPlace(text, spec) {
  const escaped = spec.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match =
    new RegExp(`at .*?[\\\\/(]${escaped}:(\\d+):\\d+`).exec(text) ??
    new RegExp(`${escaped}:(\\d+):\\d+`).exec(text);
  return match ? Number(match[1]) : undefined;
}

function toError(node, test) {
  // Retries ("flakyFailure") keep the error in a <stackTrace> child.
  const text = [node, ...find(node, 'stackTrace')]
    .map((n) => n.text.trim())
    .join('\n')
    .trim();
  const { message = '', file, line } = node.attributes;
  return {
    message: message || text.split('\n')[0] || 'Failed',
    details: text,
    file: file ?? test.file,
    line: line ? Number(line) : test.spec ? playwrightPlace(text, test.spec) : undefined,
  };
}

/**
 * Tests of one report: { file, name, validates, status, seconds, errors }, where status is
 * passed, failed, flaky (failed, then passed on retry) or skipped.
 */
export function readReport(path) {
  const root = parseXml(readFileSync(path, 'utf8'));
  const suites = find(root, 'testsuites').flatMap((node) => find(node, 'testsuite'));
  return suites.flatMap((suite) =>
    find(suite, 'testcase').map((node) => {
      const { classname = '', file, name, time } = node.attributes;
      const spec = file || !/\.spec\.ts$/.test(classname) ? undefined : classname;
      const test = {
        name,
        spec,
        file: file ?? (spec ? `e2e/tests/${spec}` : classname),
        seconds: Number(time ?? 0),
        validates: find(node, 'properties')
          .flatMap((list) => find(list, 'property'))
          .find((property) => property.attributes.name === 'validates')?.attributes.value,
      };
      const failures = node.children.filter((c) => c.name === 'failure' || c.name === 'error');
      const flaky = node.children.filter((c) => /^flaky(Failure|Error)$/.test(c.name));
      const status =
        failures.length > 0
          ? 'failed'
          : find(node, 'skipped').length > 0
            ? 'skipped'
            : flaky.length > 0
              ? 'flaky'
              : 'passed';
      return { ...test, status, errors: [...failures, ...flaky].map((e) => toError(e, test)) };
    }),
  );
}
