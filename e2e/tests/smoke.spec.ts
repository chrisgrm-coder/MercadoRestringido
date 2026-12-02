import { expect, test } from '@playwright/test';

test('home page renders and reaches the API through the /api proxy', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to MercadoRestringido' })).toBeVisible();
  await expect(page.getByTestId('api-status')).toHaveText('online');
  await expect(page.getByRole('searchbox', { name: 'Search' })).toBeVisible();

  // Same-origin proxy: the browser-facing origin forwards /api/* to NestJS.
  const health = await request.get('/api/health');
  expect(health.ok()).toBeTruthy();
  expect(await health.json()).toMatchObject({ status: 'ok' });
});

test('fake PSP is up and lists the test cardholders', async ({ page }) => {
  await page.goto('http://localhost:4100/');
  await expect(page.getByRole('heading', { name: 'Fake payment service provider' })).toBeVisible();
  await expect(page.getByText('APRO')).toBeVisible();
});
