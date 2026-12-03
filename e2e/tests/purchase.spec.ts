import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { firstLink, waitForEmail } from './support/inbox.js';

/**
 * v0.1 happy path, as a first-time visitor: browse without an account, sign up only when
 * buying, confirm the email, survive a rejected card and pay with an approved one.
 * Uses the demo seed (`pnpm bootstrap`).
 */
test('a guest finds a product, signs up at checkout and buys it', async ({ page, request }) => {
  const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;

  // Browse and search: no sign-in needed.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Popular right now' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search products' }).fill('phone case');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=phone\+case/);
  await page.getByTestId('listing-card').filter({ hasText: 'Shockproof phone case' }).click();
  await expect(page.getByRole('heading', { name: /Shockproof phone case/ })).toBeVisible();
  await expect(page.getByTestId('seller-nickname')).toHaveText('TECH_CORNER');

  // Buying asks for an account, then comes back to the checkout.
  await page.getByRole('button', { name: 'Buy now' }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Erika Tester');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/checkout\?listing=/);
  await expect(page.getByTestId('verify-email-step')).toBeVisible();

  // The verification link signs the email off and returns to the checkout.
  const html = await waitForEmail(request, email, 'Verify your MercadoRestringido account');
  await page.goto(firstLink(html));
  await expect(page).toHaveURL(/\/checkout\?listing=/);
  await expect(page.getByRole('heading', { name: 'Where should we send it?' })).toBeVisible();

  await page.getByLabel('Recipient').fill('Erika Tester');
  await page.getByLabel('Phone').fill('+54 11 5555-1234');
  await page.getByLabel('Street').fill('Avenida Siempre Viva');
  await page.getByLabel('Number').fill('742');
  await page.getByLabel('Postal code').fill('C1000');
  await page.getByLabel('City').fill('Buenos Aires');
  await page.getByLabel('State / province').fill('CABA');
  await page.getByRole('button', { name: 'Continue to payment' }).click();

  // OTHE is rejected; APRO is approved.
  const pay = async (holder: string) => {
    await page.getByLabel('Card number').fill('4509 9535 6623 3704');
    await page.getByLabel('Cardholder name').fill(holder);
    await page.getByLabel('Expiry (MM/YY)').fill('11/30');
    await page.getByLabel('Security code').fill('123');
    await page.getByRole('button', { name: 'Pay', exact: true }).click();
  };
  await pay('OTHE');
  await expect(page.getByTestId('payment-message')).toContainText('rejected');
  await pay('APRO');

  await expect(page).toHaveURL(/\/account\/purchases\/[\w-]+\?paid=1/);
  await expect(page.getByTestId('purchase-confirmed')).toBeVisible();
  await expect(page.getByTestId('order-status')).toHaveText('Paid');

  await page.goto('/account/purchases');
  await expect(page.getByTestId('order-row').first()).toContainText('Shockproof phone case');

  // The buyer's receipt goes out asynchronously (outbox -> event bus -> email).
  await waitForEmail(request, email, 'Your purchase is confirmed');
});
