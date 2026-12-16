// Runs the whole local site (`pnpm dev`) in the background, independent of any terminal.
// Usage: pnpm site:start | pnpm site:stop | pnpm site:status
// Claude Code hooks (.claude/settings.local.json) call it too: `hook-start` on SessionStart and
// session-end-hook.mjs on SessionEnd.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, TOOLS_DIR } from './tools.mjs';

const SELF = fileURLToPath(import.meta.url);
const PID_FILE = join(TOOLS_DIR, 'site.pid');
const LOG_FILE = join(TOOLS_DIR, 'site.log');
// Left by `pnpm site:stop`: a stop on request lasts until the next session.
const STOPPED_FILE = join(TOOLS_DIR, 'site.stopped');
const PORTS = { web: 3000, api: 4000, 'fake PSP': 4100 };

function isPortOpen(port) {
  const tryHost = (host) =>
    new Promise((resolve) => {
      const socket = createConnection({ port, host, timeout: 1_000 });
      const done = (open) => {
        socket.destroy();
        resolve(open);
      };
      socket.once('connect', () => done(true));
      socket.once('timeout', () => done(false));
      socket.once('error', () => done(false));
    });
  return Promise.all(['127.0.0.1', '::1'].map(tryHost)).then((open) => open.includes(true));
}

async function downPorts() {
  const states = await Promise.all(
    Object.entries(PORTS).map(async ([name, port]) => [name, await isPortOpen(port)]),
  );
  return states.filter(([, open]) => !open).map(([name]) => name);
}

/** The background process, only if its pid still belongs to this script (pids are reused). */
function runningPid() {
  if (!existsSync(PID_FILE)) return null;
  const pid = Number(readFileSync(PID_FILE, 'utf8'));
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    const command =
      process.platform === 'win32'
        ? execFileSync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`,
            ],
            { encoding: 'utf8', windowsHide: true },
          )
        : execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });
    return command.includes('site.mjs') ? pid : null;
  } catch {
    return null;
  }
}

export async function startSite() {
  rmSync(STOPPED_FILE, { force: true });
  const down = await downPorts();
  if (down.length === 0) return 'The site is already running: http://localhost:3000';
  if (runningPid())
    return `The site is already starting (waiting for: ${down.join(', ')}). Log: ${LOG_FILE}`;
  if (down.length < Object.keys(PORTS).length)
    return `The site is only partly up (down: ${down.join(', ')}) and was started by hand, so it was left alone. Stop it and run "pnpm site:start".`;

  mkdirSync(TOOLS_DIR, { recursive: true });
  const log = openSync(LOG_FILE, 'w');
  const child = spawn(process.execPath, [SELF, 'run'], {
    cwd: ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  });
  writeFileSync(PID_FILE, String(child.pid));
  child.unref();
  return `Starting the site in the background: http://localhost:3000 (ready in about a minute). Log: ${LOG_FILE}`;
}

export function stopSite() {
  const pid = runningPid();
  if (pid) {
    try {
      if (process.platform === 'win32')
        execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(-pid, 'SIGTERM'); // the whole process group
    } catch (error) {
      // taskkill also fails when a child exits on its own meanwhile: only the result counts.
      if (runningPid()) throw error;
    }
  }
  rmSync(PID_FILE, { force: true });
  // Mailpit and Meilisearch, also when they were started by hand.
  execFileSync(process.execPath, [fileURLToPath(new URL('./stop-services.mjs', import.meta.url))], {
    stdio: 'inherit',
  });
  return pid ? 'Site stopped.' : 'The site was not running in the background.';
}

async function hookStart() {
  let source;
  try {
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    source = JSON.parse(input).source;
  } catch {
    // No payload: behave like a new session.
  }
  const message =
    source === 'clear' && existsSync(STOPPED_FILE)
      ? 'The site was stopped on request, so it stays down. Start it with "pnpm site:start".'
      : await startSite();
  console.log(
    JSON.stringify({
      systemMessage: message,
      hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: message },
    }),
  );
}

const commands = {
  start: async () => console.log(await startSite()),
  stop: () => {
    console.log(stopSite());
    writeFileSync(STOPPED_FILE, '');
  },
  status: async () => {
    const down = await downPorts();
    console.log(down.length === 0 ? 'The site is up.' : `Down: ${down.join(', ')}`);
    process.exitCode = down.length === 0 ? 0 : 1;
  },
  'hook-start': hookStart,
  // The background process itself.
  run: () =>
    spawn('pnpm dev', { cwd: ROOT, shell: true, stdio: 'inherit', windowsHide: true }).on(
      'exit',
      (code) => process.exit(code ?? 1),
    ),
};

if (process.argv[1] === SELF) {
  const command = commands[process.argv[2]];
  if (!command) {
    console.error('Usage: node scripts/site.mjs start|stop|status');
    process.exit(2);
  }
  await command();
}
