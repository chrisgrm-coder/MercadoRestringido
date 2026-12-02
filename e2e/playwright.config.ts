import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);

/**
 * Starts the API, the fake PSP and the web app (unless already running, e.g. `pnpm dev`)
 * and runs the end-to-end suite against http://localhost:3000.
 * Requires PostgreSQL with migrations applied (`pnpm bootstrap`).
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @mr/api start',
      url: 'http://localhost:4000/api/health',
      reuseExistingServer: !isCI,
      timeout: 120_000,
      cwd: '..',
    },
    {
      command: 'pnpm --filter @mr/fake-psp start',
      url: 'http://localhost:4100/health',
      reuseExistingServer: !isCI,
      timeout: 60_000,
      cwd: '..',
    },
    {
      command: 'pnpm --filter @mr/web start',
      url: 'http://localhost:3000',
      reuseExistingServer: !isCI,
      timeout: 120_000,
      cwd: '..',
    },
  ],
});
