import 'vitest';

declare module 'vitest' {
  interface TaskMeta {
    /** What the test validates, in Spanish and business language. Shown in the test reports. */
    validates?: string;
  }
}
