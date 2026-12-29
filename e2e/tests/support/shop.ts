import { type Browser, type Page, expect } from '@playwright/test';

export const DEMO_PASSWORD = 'Password123!';
const ORIGIN = 'http://localhost:3000';

/**
 * A new browser (its own cookies) signed in as a demo user. Signs in through the API, which the
 * auth specs already cover through the form, so journeys start fast.
 */
export async function browserOf(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: ORIGIN });
  const page = await context.newPage();
  const res = await page.request.post('/api/auth/sign-in/email', {
    data: { email, password: DEMO_PASSWORD },
    headers: { origin: ORIGIN },
  });
  expect(res.ok(), `sign in as ${email}`).toBe(true);
  return page;
}

/** "Comprar ahora" on a listing, to the default address, paid with an approved test card. */
export async function buyNow(page: Page, listingId: string): Promise<string> {
  await page.goto(`/listing/${listingId}`);
  // Under `next dev` a click can land before the page is hydrated and do nothing: retry it.
  await expect(async () => {
    await page.getByRole('button', { name: 'Comprar ahora' }).click();
    await expect(page).toHaveURL(/\/checkout\?listing=/, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Continuar con el pago' }).click();
  await page.getByLabel('Número de tarjeta').fill('4509 9535 6623 3704');
  await page.getByLabel('Nombre del titular').fill('APRO');
  await page.getByLabel('Vencimiento (MM/AA)').fill('11/30');
  await page.getByLabel('Código de seguridad').fill('123');
  await page.getByRole('button', { name: 'Pagar', exact: true }).click();
  await expect(page).toHaveURL(/\/account\/purchases\/[\w-]+\?paid=1/);
  return /\/account\/purchases\/([\w-]+)/.exec(page.url())![1]!;
}

/** The number on the bell, 0 when it shows none. */
export async function unreadOf(page: Page): Promise<number> {
  const badge = page.getByTestId('notification-count');
  if (!(await badge.isVisible())) return 0;
  const text = (await badge.textContent()) ?? '0';
  return text === '99+' ? 100 : Number(text);
}

/** Moves the shared simulated clock (dev tools); returns how to put it back. */
export async function advanceClock(page: Page, days: number): Promise<() => Promise<void>> {
  const move = async (byDays: number) => {
    const res = await page.request.post('/api/v1/system/clock/advance', { data: { byDays } });
    expect(res.ok(), 'the API dev tools are on (ENABLE_DEV_TOOLS)').toBe(true);
  };
  await move(days);
  return () => move(-days);
}
