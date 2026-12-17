import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { firstLink, waitForEmail } from './support/inbox.js';

/**
 * v0.4 on the es-CO storefront: a guest fills a cart from two sellers, signs up at checkout
 * (the guest cart follows them), gets a rejected card (OTHE), retries with a card the PSP
 * leaves pending (CONT) and waits until its signed webhook approves the payment.
 * Uses the demo seed (`pnpm bootstrap`) and the fake PSP's default FAKE_PSP_PENDING_SECONDS.
 */
const FUNDA = '/listing/00000000-0000-7000-8000-000000000006'; // TECH_CORNER, $ 24.900
const SARTENES = '/listing/00000000-0000-7000-8000-000000000015'; // CASA_VIVA, $ 149.900

test(
  'a guest buys a two-seller cart, rejected first, then pending and approved',
  {
    annotation: {
      type: 'validates',
      description:
        'Un visitante llena el carrito con dos vendedores, crea su cuenta, le rechazan una tarjeta y completa la compra con un pago que se aprueba después.',
    },
  },
  async ({ page, request }) => {
    test.setTimeout(120_000);
    const email = `e2e-cart-${randomUUID().slice(0, 8)}@example.com`;

    // A guest fills a cart: no account needed.
    for (const [href, title] of [
      [FUNDA, /Funda antigolpes/],
      [SARTENES, /Juego de sartenes/],
    ] as const) {
      await page.goto(href);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await page.getByRole('button', { name: 'Agregar al carrito' }).click();
      const added = page.getByRole('dialog', { name: 'Agregaste a tu carrito' });
      await expect(added).toBeVisible();
      await added.getByRole('button', { name: 'Seguir comprando' }).click();
      await expect(added).toBeHidden();
    }
    await expect(page.getByTestId('cart-count')).toHaveText('2');

    await page.getByTestId('cart-link').click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByTestId('cart-package')).toHaveCount(2);
    await expect(page.getByTestId('cart-item')).toHaveCount(2);
    const cartTotal = (await page.getByTestId('cart-total').textContent())!;

    // Checking out asks for an account; the guest cart is kept after signing up.
    await page.getByTestId('cart-checkout').click();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByRole('main').getByRole('link', { name: 'Crea tu cuenta' }).click();
    await page.getByLabel('Nombre y apellido').fill('Andrés Rincón');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Contraseña').fill('correct-horse-42');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page).toHaveURL(/\/checkout\?from=cart/);
    await expect(page.getByTestId('verify-email-step')).toBeVisible();

    const html = await waitForEmail(request, email, 'Verifica tu cuenta');
    await page.goto(firstLink(html));
    await expect(page).toHaveURL(/\/checkout\?from=cart/);

    // One package per seller, same total as the cart.
    await expect(page.getByTestId('checkout-pack')).toHaveCount(2);
    await expect(page.getByTestId('checkout-total')).toHaveText(cartTotal);
    await expect(page.getByTestId('checkout-total')).toHaveText('$ 184.700');
    await expect(page.getByTestId('shipping-label')).toHaveText('Envío estimado a Bogotá D.C.');

    await page.getByLabel('Nombre y apellido de quien recibe').fill('Andrés Rincón');
    await page.getByLabel('Teléfono').fill('+57 310 555 0101');
    await page.getByLabel('Calle, carrera o avenida').fill('Carrera 43A');
    await page.getByLabel('Número').fill('# 1-50');
    await page.getByLabel('Ciudad o municipio').fill('Medellín');
    await page.getByLabel('Departamento').selectOption('Antioquia');
    await page.getByRole('button', { name: 'Continuar con el pago' }).click();
    // From Bogotá to Antioquia shipping costs more than the estimate to Bogotá.
    await expect(page.getByTestId('shipping-label')).toHaveText('Envío a Antioquia');
    await expect(page.getByTestId('checkout-total')).toHaveText('$ 191.700');
    await expect(page.getByTestId('reserved-until')).toContainText('Guardamos tus productos');

    // Both items are Premium listings, so the whole purchase can go in interest-free
    // installments (3 at this total).
    const installments = page.getByLabel('Cuotas');
    await expect(installments.locator('option')).toHaveText([
      '1 pago de $ 191.700',
      '3 cuotas sin interés de $ 63.900',
    ]);

    // OTHE is rejected and the products stay reserved for a retry.
    await pay(page, 'OTHE');
    await expect(page.getByTestId('payment-message')).toContainText('rechazado');

    // CONT stays pending until the fake PSP approves it and calls the webhook.
    await installments.selectOption('3');
    await pay(page, 'CONT');
    await expect(page.getByTestId('payment-waiting')).toBeVisible();
    await expect(page).toHaveURL(/\/account\/purchases\?paid=1/, { timeout: 60_000 });
    await expect(page.getByTestId('purchase-confirmed')).toBeVisible();
    await expect(page.getByTestId('order-row')).toHaveCount(2);
    await expect(
      page.getByTestId('order-row').filter({ hasText: 'Funda antigolpes' }),
    ).toBeVisible();
    await expect(
      page.getByTestId('order-row').filter({ hasText: 'Juego de sartenes' }),
    ).toBeVisible();

    // What was bought leaves the cart.
    await page.goto('/cart');
    await expect(page.getByTestId('cart-empty')).toBeVisible();
    await expect(page.getByTestId('cart-count')).toHaveCount(0);

    // One receipt listing everything goes out asynchronously.
    await waitForEmail(request, email, 'Tu compra está confirmada');
  },
);

async function pay(page: Page, holder: string) {
  await page.getByLabel('Número de tarjeta').fill('4509 9535 6623 3704');
  await page.getByLabel('Nombre del titular').fill(holder);
  await page.getByLabel('Vencimiento (MM/AA)').fill('11/30');
  await page.getByLabel('Código de seguridad').fill('123');
  await page.getByRole('button', { name: 'Pagar', exact: true }).click();
}

test(
  'adding to the cart opens a panel with the units, free shipping and more products',
  {
    annotation: {
      type: 'validates',
      description:
        'Al agregar al carrito se abre un panel con las unidades, lo que falta para el envío gratis y otros productos recomendados.',
    },
  },
  async ({ page }) => {
    await page.goto(FUNDA);
    const addToCart = page.getByRole('button', { name: 'Agregar al carrito' });
    await addToCart.click();

    const added = page.getByRole('dialog', { name: 'Agregaste a tu carrito' });
    await expect(added).toBeVisible();
    await expect(added).toContainText('Funda antigolpes');
    await expect(added.getByTestId('added-quantity')).toHaveText('1 unidad en tu carrito');
    // $ 79.900 - $ 24.900 for free shipping from this seller.
    await expect(added.getByTestId('free-shipping-progress')).toHaveText(
      'Agrega $ 55.000 más en productos de TECH_CORNER y tu envío es gratis.',
    );
    await expect(
      added.getByRole('region', { name: 'Más productos de TECH_CORNER' }).getByRole('link'),
    ).not.toHaveCount(0);
    await expect(
      added.getByRole('region', { name: 'También te puede interesar' }).getByRole('link'),
    ).not.toHaveCount(0);

    // Esc closes it and gives focus back; adding again shows the new total.
    await page.keyboard.press('Escape');
    await expect(added).toBeHidden();
    await expect(addToCart).toBeFocused();
    await addToCart.click();
    await expect(added.getByTestId('added-quantity')).toHaveText('2 unidades en tu carrito');
    await expect(added.getByTestId('free-shipping-progress')).toContainText('Agrega $ 30.100 más');

    // A recommendation only leads to its product page: adding is decided there.
    const recommendation = added
      .getByRole('region', { name: 'Más productos de TECH_CORNER' })
      .getByRole('link')
      .first();
    const href = await recommendation.getAttribute('href');
    await recommendation.click();
    await expect(page).toHaveURL(href!);
    await expect(added).toBeHidden();
    await expect(page.getByTestId('cart-count')).toHaveText('2');

    // "Ir al carrito" from the panel; the cart shows the same free-shipping hint.
    await page.goto(FUNDA);
    await addToCart.click();
    await added.getByRole('link', { name: 'Ir al carrito' }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByTestId('free-shipping-progress')).toContainText('Agrega $ 5.200 más');
  },
);
