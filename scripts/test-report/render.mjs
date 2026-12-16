// The same report as Markdown (GitHub job summary), self-contained HTML and console text.
import { styleText } from 'node:util';
import { moduleOf } from './modules.mjs';

const STATUS = {
  failed: { icon: '❌', label: 'Falló', color: 'red' },
  flaky: { icon: '⚠️', label: 'Inestable', color: 'yellow' },
  skipped: { icon: '⏭️', label: 'Omitida', color: 'gray' },
  passed: { icon: '✅', label: 'Pasó', color: 'green' },
};
const ORDER = Object.keys(STATUS);
const NO_DESCRIPTION = '(sin descripción)';
const MAX_DETAILS = 4_000;
// GitHub drops a step summary over 1 MiB, so only the first failures carry the full error.
const MAX_DETAILED = 50;

const duration = (seconds) =>
  seconds >= 60
    ? `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`
    : seconds >= 1
      ? `${seconds.toFixed(1)} s`
      : `${Math.round(seconds * 1000)} ms`;
const place = (error) => (error.line ? `${error.file}:${error.line}` : error.file);
const clip = (text) =>
  text.length > MAX_DETAILS ? `${text.slice(0, MAX_DETAILS)}\n… (recortado)` : text;
const firstLine = (text) => text.split('\n').find((line) => line.trim()) ?? '';

export function buildReport(title, tests, missing) {
  const count = (list) => {
    const counts = { failed: 0, flaky: 0, skipped: 0, passed: 0 };
    for (const test of list) counts[test.status]++;
    return { ...counts, total: list.length, seconds: list.reduce((t, x) => t + x.seconds, 0) };
  };
  const groups = Map.groupBy(tests, (test) => moduleOf(test.file));
  const modules = [...groups]
    .map(([name, list]) => ({
      name,
      ...count(list),
      tests: list.toSorted((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)),
    }))
    .toSorted((a, b) => b.failed - a.failed || a.name.localeCompare(b.name, 'es'));
  const totals = count(tests);
  return {
    title,
    missing,
    modules,
    totals,
    ok: totals.failed === 0 && missing.length === 0 && totals.total > 0,
    failed: tests.filter((test) => test.status === 'failed'),
    flaky: tests.filter((test) => test.status === 'flaky'),
  };
}

const totalsText = (t) =>
  [
    `${t.passed} pasaron`,
    `${t.failed} fallaron`,
    ...(t.flaky ? [`${t.flaky} inestables`] : []),
    `${t.skipped} omitidas`,
    duration(t.seconds),
  ].join(' · ');
const missingText = (path) =>
  `No hay reporte en ${path}: las pruebas no arrancaron o se interrumpieron. Revisa el log del paso.`;

const html = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
// Test names and messages are data: no Markdown in them may take effect in the summary.
const markdown = (text) =>
  html(text)
    .replaceAll(/[\\`*_[\]|~#@]/g, (character) => `&#${character.codePointAt(0)};`)
    .replaceAll(/\s*\n\s*/g, ' ');

function sourceLink(error) {
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_SHA: sha } = process.env;
  const code = `<code>${html(place(error))}</code>`;
  if (!server || !repo || !sha) return code;
  const url = `${server}/${repo}/blob/${sha}/${error.file}${error.line ? `#L${error.line}` : ''}`;
  return `<a href="${html(url)}">${code}</a>`;
}

const failureHtml = (test, withDetails) => [
  `<p>❌ <strong>${html(test.validates ?? NO_DESCRIPTION)}</strong><br>${html(moduleOf(test.file))} · ${html(test.name)}</p>`,
  ...test.errors.map((error) =>
    [
      `<p>${sourceLink(error)}</p>`,
      `<pre>${html(withDetails ? clip(error.details || error.message) : firstLine(error.message))}</pre>`,
    ].join('\n'),
  ),
];

export function toMarkdown(report) {
  const { totals, failed, flaky } = report;
  const lines = [
    `## ${report.ok ? '✅' : '❌'} ${report.title}`,
    '',
    '| Total | Pasaron | Fallaron | Inestables | Omitidas | Duración |',
    '| ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${totals.total} | ${totals.passed} | ${totals.failed} | ${totals.flaky} | ${totals.skipped} | ${duration(totals.seconds)} |`,
    '',
    ...report.missing.map((path) => `- ❌ ${markdown(missingText(path))}`),
    '',
  ];
  if (failed.length > 0) {
    lines.push(`### Fallos (${failed.length})`, '');
    failed.forEach((test, i) => lines.push(...failureHtml(test, i < MAX_DETAILED), ''));
  }
  if (flaky.length > 0) {
    lines.push(`### Inestables (${flaky.length})`, '', 'Fallaron y pasaron al reintentar.', '');
    for (const test of flaky) {
      const error = test.errors[0];
      lines.push(
        `- ${markdown(test.validates ?? test.name)}${error ? ` ${sourceLink(error)}: ${markdown(firstLine(error.message))}` : ''}`,
      );
    }
    lines.push('');
  }
  lines.push('### Detalle por módulo', '');
  for (const module of report.modules) {
    const icon = module.failed > 0 ? '❌' : module.flaky > 0 ? '⚠️' : '✅';
    lines.push(
      `<details><summary>${icon} <strong>${html(module.name)}</strong>: ${totalsText(module)}</summary>`,
      '',
      '| Prueba | Qué valida | Resultado | Duración |',
      '| --- | --- | --- | ---: |',
      ...module.tests.map(
        (test) =>
          `| ${markdown(test.name)} | ${markdown(test.validates ?? NO_DESCRIPTION)} | ${STATUS[test.status].icon} ${STATUS[test.status].label} | ${duration(test.seconds)} |`,
      ),
      '',
      '</details>',
      '',
    );
  }
  return `${lines.join('\n')}\n`;
}

export function toHtml(report) {
  const { totals, failed } = report;
  const row = (test) =>
    `<tr class="${test.status}"><td>${html(test.name)}<br><small>${html(test.file)}</small></td><td>${html(test.validates ?? NO_DESCRIPTION)}</td><td>${STATUS[test.status].icon} ${STATUS[test.status].label}</td><td class="n">${duration(test.seconds)}</td></tr>`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(report.title)}</title>
<style>
:root { color-scheme: light dark; }
body { font: 15px/1.5 system-ui, sans-serif; max-width: 1100px; margin: 2rem auto; padding: 0 1rem; }
table { border-collapse: collapse; width: 100%; margin: .5rem 0 1rem; }
th, td { text-align: left; vertical-align: top; padding: .4rem .6rem; border-bottom: 1px solid #8884; }
.n { text-align: right; white-space: nowrap; }
td:nth-child(3) { white-space: nowrap; }
tr.failed { background: #f002; }
tr.flaky { background: #fa02; }
small { opacity: .7; }
summary { cursor: pointer; padding: .4rem 0; }
pre { overflow-x: auto; padding: .8rem; background: #8882; border-radius: 6px; }
</style>
</head>
<body>
<h1>${report.ok ? '✅' : '❌'} ${html(report.title)}</h1>
<p>${totals.total} pruebas: ${totalsText(totals)}</p>
${report.missing.map((path) => `<p>❌ ${html(missingText(path))}</p>`).join('\n')}
${failed.length > 0 ? `<h2>Fallos (${failed.length})</h2>\n${failed.flatMap((test) => failureHtml(test, true)).join('\n')}` : ''}
<h2>Detalle por módulo</h2>
${report.modules
  .map(
    (module) => `<details${module.failed + module.flaky > 0 ? ' open' : ''}>
<summary><strong>${html(module.name)}</strong>: ${totalsText(module)}</summary>
<table><thead><tr><th>Prueba</th><th>Qué valida</th><th>Resultado</th><th class="n">Duración</th></tr></thead>
<tbody>
${module.tests.map(row).join('\n')}
</tbody></table>
</details>`,
  )
  .join('\n')}
</body>
</html>
`;
}

export function toConsole(report) {
  const paint = (color, text) => styleText(color, text);
  const lines = ['', styleText('bold', report.title), ''];
  for (const module of report.modules) {
    lines.push(`${styleText('bold', module.name)}  ${paint('gray', totalsText(module))}`);
    const uses = Map.groupBy(module.tests, (test) => test.validates);
    for (const test of module.tests) {
      const { color, label } = STATUS[test.status];
      // Parameterised tests share one description: the name tells the cases apart.
      const text =
        test.validates && uses.get(test.validates).length === 1
          ? test.validates
          : `${test.validates ?? NO_DESCRIPTION} [${test.name}]`;
      lines.push(
        `  ${paint(color, label.padEnd(9))} ${text} ${paint('gray', duration(test.seconds))}`,
      );
    }
    lines.push('');
  }
  if (report.failed.length > 0) {
    lines.push(paint('red', `Fallos (${report.failed.length})`), '');
    for (const test of report.failed) {
      lines.push(`${paint('red', '✗')} ${test.validates ?? NO_DESCRIPTION}`, `  ${test.name}`);
      for (const error of test.errors)
        lines.push(
          `  ${paint('cyan', place(error))}`,
          ...clip(error.details || error.message)
            .split('\n')
            .map((line) => `    ${line}`),
        );
      lines.push('');
    }
  }
  lines.push(...report.missing.map((path) => paint('red', missingText(path))));
  lines.push(
    paint(
      report.ok ? 'green' : 'red',
      `${report.totals.total} pruebas: ${totalsText(report.totals)}`,
    ),
    '',
  );
  return lines.join('\n');
}
