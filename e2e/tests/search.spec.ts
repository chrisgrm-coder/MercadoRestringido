import { expect, test } from '@playwright/test';

test(
  'a shopper picks a suggestion, filters by a facet and removes the filter',
  {
    annotation: {
      type: 'validates',
      description:
        'El comprador usa una sugerencia del buscador, aplica un filtro y al quitarlo recupera los resultados.',
    },
  },
  async ({ page }) => {
    await page.goto('/');

    // Suggestions appear while typing and can be chosen with the keyboard.
    const box = page.getByRole('combobox', { name: 'Buscar productos' });
    await box.fill('smart t');
    const suggestions = page.getByRole('listbox', { name: 'Sugerencias de búsqueda' });
    await expect(suggestions.getByRole('option').first()).toContainText('Smart TV');
    await box.press('ArrowDown');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=Smart\+TV|\/search\?q=Smart%20TV/);

    // A facet value narrows the results and becomes a removable chip.
    const count = page.getByTestId('result-count');
    const before = await count.textContent();
    const category = page.getByTestId('facet-category').getByRole('link').first();
    await category.click();
    await expect(page.getByTestId('applied-filter')).toHaveCount(1);
    await expect(page.getByTestId('listing-card').first()).toBeVisible();

    await page.getByTestId('applied-filter').click();
    await expect(page.getByTestId('applied-filter')).toHaveCount(0);
    await expect(count).toHaveText(before ?? '');
  },
);
