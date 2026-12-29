import { expect, test } from '@playwright/test';
import { browserOf, buyNow } from './support/shop.js';

// Demo data (pnpm bootstrap): "Esterilizador Arrullo Go 5" is sold by seller5 (MUNDO_JUGUETE).
const LISTING = '00000000-0000-7000-8000-000000000265';

test(
  'the buyer cancels before dispatch and both sides see the money go back',
  {
    annotation: {
      type: 'validates',
      description:
        'El comprador cancela su compra antes del despacho: ve la devolución, al vendedor le llega "No despaches" en la campana y en Mi dinero la venta aparece cancelada.',
    },
  },
  async ({ browser }) => {
    test.setTimeout(60_000);
    const buyer = await browserOf(browser, 'buyer@demo.local');
    const seller = await browserOf(browser, 'seller5@demo.local');
    const orderId = await buyNow(buyer, LISTING);

    const cancel = buyer.getByTestId('cancel-order');
    await cancel.getByRole('button', { name: 'Cancelar compra' }).click();
    await cancel.getByLabel('Ya no lo quiero').check();
    await cancel.getByRole('button', { name: /Sí, cancelar y recibir/ }).click();
    await expect(buyer.getByText(/te devolvemos|te devolvimos/i).first()).toBeVisible();
    await expect(buyer.getByTestId('cancel-order')).toHaveCount(0);

    // The seller is told not to ship it, and the sale leaves their pending money.
    await seller.goto('/account/notifications');
    const told = seller.locator(
      `[data-type="sale_cancelled"][data-link="/account/sales/${orderId}"]`,
    );
    await expect
      .poll(
        async () => {
          await seller.reload();
          return told.isVisible();
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    await told.click();
    await expect(seller).toHaveURL(new RegExp(`/account/sales/${orderId}`));
    await expect(seller.getByTestId('cancel-order')).toHaveCount(0);

    // This sale's refund, found by its link (other runs left movements of the same product).
    await seller.goto('/account/wallet');
    const refund = seller
      .getByTestId('wallet-movements')
      .locator('li', { has: seller.locator(`a[href="/account/sales/${orderId}"]`) })
      .filter({ hasText: 'Venta cancelada' });
    await expect
      .poll(
        async () => {
          await seller.reload();
          return refund.count();
        },
        { timeout: 20_000 },
      )
      .toBe(1);
  },
);
