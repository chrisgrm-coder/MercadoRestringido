import type { SimClockDto } from '@mr/contracts';
import { apiGet } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface Health {
  status: string;
}

export const metadata = { title: 'System status' };

export default async function StatusPage() {
  const [health, clock] = await Promise.all([
    apiGet<Health>('/api/health'),
    apiGet<SimClockDto>('/api/v1/system/clock'),
  ]);

  return (
    <div className="space-y-8">
      <section className="rounded-xl bg-card p-8 shadow-sm">
        <h1 className="text-3xl font-semibold tracking-tight">System status</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          A Mercado Libre-style marketplace built as a learning exercise. Everything runs on your
          machine and every external service is simulated.
        </p>
      </section>

      <section className="rounded-xl bg-card p-6 shadow-sm" aria-labelledby="status-heading">
        <h2 id="status-heading" className="text-lg font-medium">
          System status
        </h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">API</dt>
            <dd
              data-testid="api-status"
              className={health?.status === 'ok' ? 'text-success' : 'text-destructive'}
            >
              {health?.status === 'ok' ? 'online' : 'offline'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Simulated time</dt>
            <dd data-testid="sim-time">
              {clock ? new Date(clock.now).toUTCString() : 'unavailable'}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
