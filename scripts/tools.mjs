// Local service binaries (no Docker needed). Versions are pinned for reproducibility.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const TOOLS_DIR = join(ROOT, '.tools');

const isWindows = process.platform === 'win32';
const exe = isWindows ? '.exe' : '';

function platformArch() {
  const os = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
  const arch = { x64: 'amd64', arm64: 'aarch64' }[process.arch];
  if (!os || !arch) throw new Error(`Unsupported platform ${process.platform}/${process.arch}`);
  return { os, arch };
}

export const MEILISEARCH = {
  name: 'meilisearch',
  version: 'v1.59.0',
  binary: join(TOOLS_DIR, `meilisearch${exe}`),
  url() {
    const { os, arch } = platformArch();
    const asset = `meilisearch-${os === 'macos' ? 'macos' : os}-${arch}${exe}`;
    return `https://github.com/meilisearch/meilisearch/releases/download/${this.version}/${asset}`;
  },
};

export const MAILPIT = {
  name: 'mailpit',
  version: 'v1.34.1',
  binary: join(TOOLS_DIR, `mailpit${exe}`),
  url() {
    const { os, arch } = platformArch();
    const mailpitOs = os === 'macos' ? 'darwin' : os;
    const mailpitArch = arch === 'aarch64' ? 'arm64' : arch;
    const ext = os === 'windows' ? 'zip' : 'tar.gz';
    return `https://github.com/axllent/mailpit/releases/download/${this.version}/mailpit-${mailpitOs}-${mailpitArch}.${ext}`;
  },
};
