// Claude Code SessionEnd hook: stops the local site when a session really ends.
// `/clear` and switching with `/resume` also fire SessionEnd, but the work goes on, so the
// site is left running then.
import { stopSite } from './site.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;

let reason;
try {
  reason = JSON.parse(input).reason;
} catch {
  // No payload: behave like a real session end.
}

if (reason === 'clear' || reason === 'resume') {
  console.log(`Session ${reason}: local site left running.`);
} else {
  console.log(stopSite());
}
