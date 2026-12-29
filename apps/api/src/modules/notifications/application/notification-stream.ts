import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import pg from 'pg';
import { filter, map, type Observable, Subject } from 'rxjs';
import { ENV, type Env } from '../../../config/env.js';

/** PostgreSQL channel; the payload is the id of the user whose notifications changed. */
export const NOTIFICATIONS_CHANNEL = 'notifications';
const RECONNECT_MS = 2_000;

/**
 * Tells open pages that a user's notifications changed. Writers call `pg_notify` inside their
 * transaction, so PostgreSQL announces the change only once it is committed, and to every API
 * process (workers and web may be split). One LISTEN connection per process.
 */
@Injectable()
export class NotificationStream implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(NotificationStream.name);
  private readonly changes$ = new Subject<string>();
  private client: pg.Client | null = null;
  private readonly retired = new WeakSet<pg.Client>();
  private stopped = false;

  constructor(@Inject(ENV) private readonly env: Env) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.connect();
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    this.changes$.complete();
    await this.client?.end().catch(() => undefined);
  }

  /** Emits each time the notifications of `userId` change (new, or read elsewhere). */
  changesOf(userId: string): Observable<void> {
    return this.changes$.pipe(
      filter((id) => id === userId),
      map(() => undefined),
    );
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new pg.Client({ connectionString: this.env.DATABASE_URL });
    client.on('notification', ({ channel, payload }) => {
      if (channel === NOTIFICATIONS_CHANNEL && payload) this.changes$.next(payload);
    });
    client.on('error', (error) => {
      this.logger.warn(`Notification listener lost its connection: ${error.message}`);
      this.retry(client);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${NOTIFICATIONS_CHANNEL}`);
      this.client = client;
    } catch (error) {
      this.logger.warn(`Notification listener could not connect: ${(error as Error).message}`);
      this.retry(client);
    }
  }

  private retry(client: pg.Client): void {
    if (this.retired.has(client)) return; // an error and a failed connect for the same client
    this.retired.add(client);
    if (this.client === client) this.client = null;
    void client.end().catch(() => undefined);
    if (this.stopped) return;
    setTimeout(() => void this.connect(), RECONNECT_MS).unref();
  }
}
