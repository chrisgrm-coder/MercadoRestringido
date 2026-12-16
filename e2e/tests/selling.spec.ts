import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { firstLink, waitForEmail } from './support/inbox.js';

const PICTURE = fileURLToPath(new URL('./fixtures/sneaker.jpg', import.meta.url));

/**
 * v0.3 "Anyone can sell": a new visitor signs up from "Vender", confirms the e-mail, turns
 * seller mode on, publishes a Premium listing with variations through the wizard, finds it in
 * search and manages it from "Publicaciones".
 */
test(
  'a new user becomes a seller, publishes and finds the listing in search',
  {
    annotation: {
      type: 'validates',
      description:
        'Una persona nueva crea su cuenta, activa el modo vendedor, publica, aparece en la búsqueda y administra su publicación.',
    },
  },
  async ({ page, request }) => {
    test.setTimeout(90_000);
    const email = `e2e-seller-${randomUUID().slice(0, 8)}@example.com`;
    // Letters only: digits could look like a phone number to the moderation.
    const tag = Math.random()
      .toString(36)
      .replace(/[^a-z]/g, '')
      .slice(0, 6);
    const title = `Tenis Veloz para correr ${tag}`;

    // Sign up from "Vender" and confirm the e-mail at the step that needs it.
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'Vender' }).click();
    await page.getByRole('link', { name: 'Crea tu cuenta para vender' }).click();
    await page.getByLabel('Nombre y apellido').fill('Camila Rojas');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Contraseña').fill('correct-horse-42');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByText('Confirma tu e-mail para vender')).toBeVisible();
    await page.goto(firstLink(await waitForEmail(request, email, 'Verifica tu cuenta')));
    await expect(page).toHaveURL(/\/sell/);

    // Seller terms are required.
    await page.getByRole('button', { name: 'Empezar a vender' }).click();
    await expect(page.getByText('Acepta los términos para continuar.')).toBeVisible();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Empezar a vender' }).click();
    await expect(page.getByTestId('seller-ready')).toBeVisible();
    await page.getByRole('link', { name: 'Publicar un producto' }).click();

    // 1. Category.
    await page.getByTestId('sell-roots').getByRole('button', { name: 'Ropa y Calzado' }).click();
    await page.getByTestId('sell-leaves').getByRole('button', { name: 'Calzado' }).click();

    // 2. Characteristics: the brand is required; two colours in one size.
    await expect(page.getByTestId('sell-step-attributes')).toBeVisible();
    await page.getByTestId('sell-next').click();
    await expect(page.getByText('Completa este dato.')).toBeVisible();
    await page.getByLabel('Marca *').fill('Veloz');
    await expect(page.getByText('Completa este dato.')).toHaveCount(0);
    await page.getByTestId('sell-has-variations').check();
    for (const colour of ['Negro', 'Blanco']) {
      await page.getByTestId('sell-value-color').fill(colour);
      await page.getByTestId('sell-value-color').press('Enter');
    }
    await page.getByTestId('sell-value-size').fill('40');
    await page.getByTestId('sell-value-size').press('Enter');
    await expect(page.getByTestId('sell-combinations').locator('tbody tr')).toHaveCount(2);
    await page.getByLabel('Stock: Negro · 40').fill('3');
    await page.getByLabel('Stock: Blanco · 40').fill('2');
    await page.getByTestId('sell-next').click();

    // 3. Title, price and a Premium listing, with the fee quote in whole pesos.
    await page.getByLabel('Título').fill(title);
    await page.getByLabel('Precio (COP)').fill('180.000');
    await expect(page.getByTestId('sell-type-premium')).toContainText('Recibes $ 146.700');
    await page.getByTestId('sell-type-premium').click();
    await page.getByTestId('sell-next').click();

    // 4. Pictures: over 10 MB is refused before uploading; then a real one.
    await page.getByTestId('sell-picture-input').setInputFiles({
      name: 'enorme.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.alloc(11 * 1024 * 1024),
    });
    await expect(page.getByText('enorme.jpg pesa más de 10 MB.')).toBeVisible();
    await page.getByTestId('sell-picture-input').setInputFiles(PICTURE);
    await expect(page.getByTestId('sell-pictures').locator('li')).toHaveCount(1);
    await page.getByTestId('sell-next').click();

    // 5. Preview and publish.
    const preview = page.getByTestId('sell-preview');
    await expect(preview).toContainText(title);
    await expect(preview).toContainText('5 disponibles');
    await page.getByTestId('sell-next').click();
    await expect(page.getByTestId('listing-published')).toBeVisible();

    // Shoppers find it in search (indexed in the background) and see the Premium installments.
    await expect(async () => {
      await page.goto(`/search?q=${tag}`);
      await expect(page.getByTestId('listing-card').filter({ hasText: title })).toHaveCount(1);
    }).toPass({ timeout: 30_000 });
    await page.getByTestId('listing-card').filter({ hasText: title }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByTestId('listing-price')).toHaveText('$ 180.000');
    await expect(page.getByText('Mismo precio en 3 cuotas de $ 60.000')).toBeVisible();

    // "Publicaciones": pause, reactivate, change price and stock, then close for good.
    await page.goto('/account/listings');
    const row = page.getByTestId('my-listing').filter({ hasText: title });
    await expect(row.getByTestId('my-listing-status')).toHaveText('Activa');
    await row.getByRole('button', { name: 'Pausar' }).click();
    await expect(row.getByTestId('my-listing-status')).toHaveText('Pausada');
    await row.getByRole('button', { name: 'Activar' }).click();
    await expect(row.getByTestId('my-listing-status')).toHaveText('Activa');
    await row.getByRole('button', { name: 'Modificar' }).click();
    await row.getByLabel('Precio (COP)').fill('175.000');
    await row.getByLabel('Color: Negro · Talla: 40').fill('7');
    await row.getByRole('button', { name: 'Guardar' }).click();
    await expect(row).toContainText('$ 175.000');
    await expect(row).toContainText('Stock: 9');
    await row.getByRole('button', { name: 'Finalizar' }).click();
    await row.getByRole('button', { name: 'Sí, finalizar' }).click();
    await expect(row.getByTestId('my-listing-status')).toHaveText('Finalizada');
  },
);
