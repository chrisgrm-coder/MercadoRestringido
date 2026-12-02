/**
 * The only way domain code may ask "what time is it?".
 * Never call `new Date()` / `Date.now()` in business logic: use the injected Clock, so
 * the simulated clock can fast-forward deadlines (shipping, payment expiry, fund release).
 */
export abstract class Clock {
  abstract now(): Date;
}

/** Fixed clock for unit tests. */
export class FixedClock extends Clock {
  constructor(private current: Date) {
    super();
  }

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
