// Downloads the Meilisearch and Mailpit binaries into .tools/ (git-ignored).
// Usage: pnpm tools:install
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MAILPIT, MEILISEARCH, TOOLS_DIR } from './tools.mjs';

async function download(url, destination) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
}

export async function installTools() {
  mkdirSync(TOOLS_DIR, { recursive: true });

  if (!existsSync(MEILISEARCH.binary)) {
    console.log(`Downloading Meilisearch ${MEILISEARCH.version}…`);
    await download(MEILISEARCH.url(), MEILISEARCH.binary);
    if (process.platform !== 'win32') chmodSync(MEILISEARCH.binary, 0o755);
  } else {
    console.log('Meilisearch already installed.');
  }

  if (!existsSync(MAILPIT.binary)) {
    console.log(`Downloading Mailpit ${MAILPIT.version}…`);
    const url = MAILPIT.url();
    const archiveName = url.endsWith('.zip') ? 'mailpit.zip' : 'mailpit.tar.gz';
    await download(url, join(TOOLS_DIR, archiveName));
    // Windows ships bsdtar (which reads .zip) in System32. Prefer it explicitly: Git Bash's
    // GNU tar would shadow it on PATH and cannot extract zips. Relative paths avoid "K:"
    // being parsed as a remote host.
    const tar =
      process.platform === 'win32'
        ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
        : 'tar';
    execFileSync(tar, ['-xf', archiveName], { cwd: TOOLS_DIR, stdio: 'inherit' });
    rmSync(join(TOOLS_DIR, archiveName));
    if (process.platform !== 'win32') chmodSync(MAILPIT.binary, 0o755);
  } else {
    console.log('Mailpit already installed.');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  await installTools();
  console.log(`Tools ready in ${TOOLS_DIR}`);
}
