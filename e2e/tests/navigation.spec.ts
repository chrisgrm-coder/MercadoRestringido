import { expect, test } from '@playwright/test';

test(
  'the mega-menu opens on hover and leads to a subcategory',
  {
    annotation: {
      type: 'validates',
      description:
        'El menú de categorías se abre al pasar el mouse y lleva a la subcategoría elegida.',
    },
  },
  async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Categorías' });
    const menu = page.getByTestId('category-menu');
    await expect(menu).toBeHidden();

    await nav.getByRole('button', { name: 'Categorías' }).hover();
    await expect(menu).toBeVisible();
    await menu.getByRole('listitem').getByRole('link', { name: 'Tecnología' }).hover();
    await menu.getByRole('link', { name: 'Celulares y smartphones' }).click();

    await expect(page).toHaveURL(/\/search\?category=/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Celulares y smartphones');
    await expect(menu).toBeHidden();
  },
);

test(
  'the mega-menu works with the keyboard',
  {
    annotation: {
      type: 'validates',
      description: 'El menú de categorías se puede abrir y cerrar solo con el teclado.',
    },
  },
  async ({ page }) => {
    await page.goto('/');
    const button = page
      .getByRole('navigation', { name: 'Categorías' })
      .getByRole('button', { name: 'Categorías' });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
  },
);

test(
  'the footer links to categories and shortcuts',
  {
    annotation: {
      type: 'validates',
      description: 'El enlace "Ofertas" del pie de página lleva a los productos con descuento.',
    },
  },
  async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('navigation', { name: 'Pie de página' });
    await footer.getByRole('link', { name: 'Ofertas' }).click();
    await expect(page).toHaveURL(/discount=1/);
    await expect(page.getByTestId('applied-filter')).toHaveText('Con descuento');
  },
);
