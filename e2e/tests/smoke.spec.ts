import { expect, test } from '@playwright/test';

test('the home page is a public storefront backed by the API', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Popular right now' })).toBeVisible();
  await expect(page.getByTestId('listing-card').first()).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search products' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

  // Same-origin proxy: the browser-facing origin forwards /api/* to NestJS.
  const health = await request.get('/api/health');
  expect(health.ok()).toBeTruthy();
  expect(await health.json()).toMatchObject({ status: 'ok' });
});

test('account pages send guests to sign in', async ({ page }) => {
  await page.goto('/account/purchases');
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fpurchases/);
});

test('fake PSP is up and lists the test cardholders', async ({ page }) => {
  await page.goto('http://localhost:4100/');
  await expect(page.getByRole('heading', { name: 'Fake payment service provider' })).toBeVisible();
  await expect(page.getByText('APRO')).toBeVisible();
});
