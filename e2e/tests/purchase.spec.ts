import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { firstLink, waitForEmail } from './support/inbox.js';

/**
 * v0.1 happy path on the Colombian (es-CO) storefront, as a first-time visitor: browse
 * without an account, sign up only when buying, confirm the email, survive a rejected card
 * and pay with an approved one. Uses the demo seed (`pnpm bootstrap`).
 */
test(
  'a guest finds a product, signs up at checkout and buys it',
  {
    annotation: {
      type: 'validates',
      description:
        'Un visitante busca un producto, crea su cuenta al comprar, supera un pago rechazado y termina con la compra confirmada.',
    },
  },
  async ({ page, request }) => {
    const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;

    // Browse and search: no sign-in needed.
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Lo más popular' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Buscar productos' }).fill('funda');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=funda/);
    await page.getByTestId('listing-card').filter({ hasText: 'Funda antigolpes' }).click();
    await expect(page.getByRole('heading', { name: /Funda antigolpes/ })).toBeVisible();
    await expect(page.getByTestId('listing-price')).toHaveText('$ 24.900');
    await expect(page.getByTestId('seller-nickname')).toHaveText('TECH_CORNER');

    // Buying asks for an account, then comes back to the checkout.
    await page.getByRole('button', { name: 'Comprar ahora' }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByRole('main').getByRole('link', { name: 'Crea tu cuenta' }).click();
    await page.getByLabel('Nombre y apellido').fill('Valentina Gómez');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Contraseña').fill('correct-horse-42');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page).toHaveURL(/\/checkout\?listing=/);
    await expect(page.getByTestId('verify-email-step')).toBeVisible();

    // The verification link confirms the email and returns to the checkout.
    const html = await waitForEmail(request, email, 'Verifica tu cuenta');
    await page.goto(firstLink(html));
    await expect(page).toHaveURL(/\/checkout\?listing=/);
    await expect(
      page.getByRole('heading', { name: '¿Dónde quieres recibir tu compra?' }),
    ).toBeVisible();

    // A Colombian address, without a postal code.
    await page.getByLabel('Nombre y apellido de quien recibe').fill('Valentina Gómez');
    await page.getByLabel('Teléfono').fill('+57 300 123 4567');
    await page.getByLabel('Calle, carrera o avenida').fill('Calle 93');
    await page.getByLabel('Número').fill('# 11-26');
    await page.getByLabel('Ciudad o municipio').fill('Bogotá');
    await page.getByLabel('Departamento').selectOption('Cundinamarca');
    await page.getByRole('button', { name: 'Continuar con el pago' }).click();

    // OTHE is rejected; APRO is approved.
    const pay = async (holder: string) => {
      await page.getByLabel('Número de tarjeta').fill('4509 9535 6623 3704');
      await page.getByLabel('Nombre del titular').fill(holder);
      await page.getByLabel('Vencimiento (MM/AA)').fill('11/30');
      await page.getByLabel('Código de seguridad').fill('123');
      await page.getByRole('button', { name: 'Pagar', exact: true }).click();
    };
    await pay('OTHE');
    await expect(page.getByTestId('payment-message')).toContainText('rechazado');
    await pay('APRO');

    await expect(page).toHaveURL(/\/account\/purchases\/[\w-]+\?paid=1/);
    await expect(page.getByTestId('purchase-confirmed')).toContainText('Tu compra está confirmada');
    await expect(page.getByTestId('shipment-status')).toHaveText('En preparación');

    await page.goto('/account/purchases');
    await expect(page.getByTestId('order-row').first()).toContainText('Funda antigolpes');

    // The buyer's receipt goes out asynchronously (outbox -> event bus -> email).
    await waitForEmail(request, email, 'Tu compra está confirmada');
  },
);
