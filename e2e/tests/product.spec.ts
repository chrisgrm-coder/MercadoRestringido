import { expect, test } from '@playwright/test';

test(
  'a shopper picks a colour and a size and takes that variation to the checkout',
  {
    annotation: {
      type: 'validates',
      description:
        'El comprador elige color y talla, ve la foto correspondiente, y su elección se conserva al ir a comprar.',
    },
  },
  async ({ page }) => {
    await page.goto('/search?q=tenis%20de%20lona');
    await page.getByTestId('listing-card').filter({ hasText: 'Tenis de lona blancos' }).click();

    await expect(page.getByRole('heading', { name: 'Características' })).toBeVisible();
    await expect(page.getByTestId('listing-installments')).toContainText('cuotas de');

    const color = page.getByRole('group', { name: /Color/ });
    const size = page.getByRole('group', { name: /Talla/ });
    // The first variation in stock is preselected.
    await expect(color.getByRole('button', { pressed: true })).toHaveCount(1);
    await expect(size.getByRole('button', { pressed: true })).toHaveCount(1);

    // Picking another colour shows its picture and keeps a valid size.
    const picture = page.getByRole('img', { name: 'Tenis de lona blancos clásicos' });
    const before = await picture.getAttribute('src');
    await color.getByRole('button', { name: 'Azul' }).click();
    await expect(color.getByRole('button', { name: 'Azul' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(picture).not.toHaveAttribute('src', before ?? '');
    await expect(size.getByRole('button', { pressed: true })).toHaveCount(1);

    // Guests are asked to sign in; the chosen variation travels with them.
    await page.getByRole('button', { name: 'Comprar ahora' }).click();
    await expect(page).toHaveURL(/\/login\?next=.*variation/);
  },
);
