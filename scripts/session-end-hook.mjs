// Claude Code SessionEnd hook: stops the local services when a session really ends.
// `/clear` also fires SessionEnd (reason "clear") but the work goes on in a fresh
// conversation, often with the app still running, so services are left alone then.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let input = '';
for await (const chunk of process.stdin) input += chunk;

let reason;
try {
  reason = JSON.parse(input).reason;
} catch {
  // No payload: behave like a real session end.
}

if (reason === 'clear') {
  console.log('Session cleared: local services left running.');
} else {
  const script = fileURLToPath(new URL('./stop-services.mjs', import.meta.url));
  execFileSync(process.execPath, [script], { stdio: 'inherit' });
}
