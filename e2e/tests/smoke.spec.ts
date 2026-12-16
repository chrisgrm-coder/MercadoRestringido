import { expect, test } from '@playwright/test';

test(
  'the home page is a public Spanish storefront backed by the API',
  {
    annotation: {
      type: 'validates',
      description:
        'La página de inicio abre sin cuenta, en español, con productos y conectada al sistema.',
    },
  },
  async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-CO');
    await expect(page.getByRole('heading', { name: 'Lo más popular' })).toBeVisible();
    await expect(page.getByTestId('listing-card').first()).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Buscar productos' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ingresa' })).toBeVisible();

    // Same-origin proxy: the browser-facing origin forwards /api/* to NestJS.
    const health = await request.get('/api/health');
    expect(health.ok()).toBeTruthy();
    expect(await health.json()).toMatchObject({ status: 'ok' });
  },
);

test(
  'account pages send guests to sign in',
  {
    annotation: {
      type: 'validates',
      description:
        'Quien no ha iniciado sesión y entra a su cuenta es llevado a la página de ingreso.',
    },
  },
  async ({ page }) => {
    await page.goto('/account/purchases');
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fpurchases/);
  },
);

test(
  'fake PSP is up and lists the test cardholders',
  {
    annotation: {
      type: 'validates',
      description: 'El medio de pago simulado está funcionando y muestra las tarjetas de prueba.',
    },
  },
  async ({ page }) => {
    await page.goto('http://localhost:4100/');
    await expect(
      page.getByRole('heading', { name: 'Fake payment service provider' }),
    ).toBeVisible();
    await expect(page.getByText('APRO')).toBeVisible();
  },
);
