// Stops the local Mailpit and Meilisearch started by `pnpm services` / `pnpm dev`.
// Only processes whose binary lives in this repository's .tools/ are touched.
// Usage: pnpm services:stop   (also run by a Claude Code SessionEnd hook)
import { execFileSync } from 'node:child_process';
import { MAILPIT, MEILISEARCH } from './tools.mjs';

const binaries = [MAILPIT.binary, MEILISEARCH.binary];

function stopWindows() {
  const list = binaries.map((b) => `'${b.replace(/'/g, "''")}'`).join(',');
  const script =
    `$targets = @(${list}); ` +
    `$procs = Get-Process | Where-Object { $_.Path -and ($targets -contains $_.Path) }; ` +
    `$procs | ForEach-Object { Stop-Process -Id $_.Id -Force; $_.ProcessName }`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .filter(Boolean);
}

function stopPosix() {
  const stopped = [];
  for (const binary of binaries) {
    try {
      execFileSync('pkill', ['-f', binary]);
      stopped.push(binary);
    } catch {
      // pkill exits 1 when nothing matched
    }
  }
  return stopped;
}

const stopped = process.platform === 'win32' ? stopWindows() : stopPosix();
console.log(
  stopped.length > 0
    ? `Stopped local services: ${stopped.join(', ')}`
    : 'No local services were running.',
);
