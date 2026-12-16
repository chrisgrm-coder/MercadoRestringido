import { expect, test } from '@playwright/test';

/**
 * Layout regression checks: not user journeys, but they need a real browser to compute the
 * layout, so they run with the Playwright suite.
 */

// KI-002: a product whose info column (colour and size pickers) is taller than its picture.
const TALL_INFO = '/listing/00000000-0000-7000-8000-000000000175';

test(
  'a product with a tall info column stays inside its card on desktop',
  {
    annotation: {
      type: 'validates',
      description:
        'En computador, la página de un producto con muchas opciones se ve completa, sin salirse de su recuadro.',
    },
  },
  async ({ page }) => {
    const galleryWidths: number[] = [];

    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(TALL_INFO);
      await expect(page.getByRole('heading', { name: /Camiseta básica Ruana/ })).toBeVisible();

      // No sideways scroll.
      const scrollWidth = await page.evaluate<number>('document.documentElement.scrollWidth');
      expect.soft(scrollWidth, `page width at ${width} px`).toBeLessThanOrEqual(width);

      // The buy box stays inside the card.
      const card = (await page.getByTestId('product-card').boundingBox())!;
      const addToCart = (await page
        .getByRole('button', { name: 'Agregar al carrito' })
        .boundingBox())!;
      expect
        .soft(addToCart.x + addToCart.width, `buy box at ${width} px`)
        .toBeLessThanOrEqual(card.x + card.width);

      galleryWidths.push((await page.getByTestId('gallery').boundingBox())!.width);
    }

    // The picture follows the viewport, not the height of the info column.
    expect(galleryWidths[0]).toBeLessThan(galleryWidths[1]!);
  },
);
