import type { SimClockDto } from '@mr/contracts';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { apiGet } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface Health {
  status: string;
}

const t = getDictionary().status;

export const metadata = { title: t.meta };

export default async function StatusPage() {
  const [health, clock] = await Promise.all([
    apiGet<Health>('/api/health'),
    apiGet<SimClockDto>('/api/v1/system/clock'),
  ]);

  return (
    <div className="space-y-8">
      <section className="rounded-xl bg-card p-8 shadow-sm">
        <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">{t.intro}</p>
      </section>

      <section className="rounded-xl bg-card p-6 shadow-sm">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t.api}</dt>
            <dd
              data-testid="api-status"
              className={health?.status === 'ok' ? 'text-success' : 'text-destructive'}
            >
              {health?.status === 'ok' ? t.online : t.offline}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t.simulatedTime}</dt>
            <dd data-testid="sim-time">
              {clock
                ? new Intl.DateTimeFormat(DEFAULT_LOCALE, {
                    dateStyle: 'full',
                    timeStyle: 'medium',
                  }).format(new Date(clock.now))
                : t.unavailable}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
