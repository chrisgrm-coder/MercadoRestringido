import { expect, test } from '@playwright/test';
import { advanceClock, browserOf, buyNow, unreadOf } from './support/shop.js';

// Demo data (pnpm bootstrap): "Rompecabezas 1000 piezas Juguetón Max 8" is sold by seller5
// (MUNDO_JUGUETE), with plenty of stock.
const LISTING = '00000000-0000-7000-8000-000000000221';
const TITLE = /Rompecabezas 1000 piezas/;

/**
 * The whole life of a sale in two browsers, the buyer's and the seller's: the bell, messages,
 * label and dispatch, delivery, the money released and withdrawn. It moves the simulated clock
 * ten days (the `journey` project runs it alone, after the other specs) and puts it back.
 */
test(
  'a sale goes from the payment to the seller’s bank account',
  {
    annotation: {
      type: 'validates',
      description:
        'Una venta completa: al vendedor le llega el aviso en vivo, se escriben, imprime la etiqueta y despacha, el comprador la recibe, el dinero se libera y el vendedor lo retira a su banco.',
    },
  },
  async ({ browser }) => {
    test.setTimeout(120_000);
    const buyer = await browserOf(browser, 'buyer@demo.local');
    const seller = await browserOf(browser, 'seller5@demo.local');

    // The seller is somewhere on the site; the bell is listening.
    await seller.goto('/account/sales');
    await expect(seller.getByTestId('notification-bell')).toBeVisible();
    const before = await unreadOf(seller);

    const orderId = await buyNow(buyer, LISTING);

    // "¡Vendiste!" arrives without reloading, and leads to the sale.
    await expect.poll(() => unreadOf(seller), { timeout: 15_000 }).toBeGreaterThan(before);
    await seller.getByTestId('notification-bell').click();
    const sold = seller
      .getByTestId('notification-menu')
      .locator(`[data-type="sale_new"][data-link="/account/sales/${orderId}"]`);
    await expect(sold).toContainText(TITLE);
    await sold.click();
    await expect(seller).toHaveURL(new RegExp(`/account/sales/${orderId}`));

    // They talk; a phone number never reaches the other side.
    await buyer
      .getByPlaceholder('Escribe tu mensaje…')
      .fill('¿Me la envías hoy? Mi cel es 300 555 0101');
    await buyer.getByRole('button', { name: 'Enviar' }).click();
    const incoming = seller.getByTestId('message').last();
    await expect(incoming).toContainText('¿Me la envías hoy? Mi cel es ***', { timeout: 15_000 });
    await expect(incoming).toContainText('Ocultamos datos de contacto');
    await seller.getByPlaceholder('Escribe tu mensaje…').fill('¡Claro! Sale hoy en la tarde.');
    await seller.getByRole('button', { name: 'Enviar' }).click();
    await expect(buyer.getByTestId('message').last()).toContainText('Sale hoy en la tarde', {
      timeout: 15_000,
    });

    // Label, then dispatch.
    const label = seller.waitForEvent('download');
    await seller.getByRole('button', { name: 'Imprimir etiqueta' }).click();
    expect((await label).suggestedFilename()).toMatch(/\.pdf$/);
    await seller.getByRole('button', { name: 'Ya lo despaché' }).click();
    await expect(seller.getByTestId('shipment-status')).toHaveText('En camino');

    // Ten days later: delivered, and the money was released three days after that.
    const restoreClock = await advanceClock(seller, 10);
    try {
      await expect
        .poll(
          async () => {
            await buyer.reload();
            return buyer.getByTestId('shipment-status').textContent();
          },
          { timeout: 30_000 },
        )
        .toBe('Entregado');

      await seller.goto('/account/wallet');
      await expect
        .poll(
          async () => {
            await seller.reload();
            return seller.getByTestId('wallet-available').textContent();
          },
          { timeout: 30_000 },
        )
        .not.toMatch(/^\$\s0$/u); // earlier runs withdrew everything
      await expect(seller.getByTestId('wallet-movements')).toContainText('Dinero liberado');

      // A (simulated) bank account, then withdraw everything available.
      const bankAccount = seller.getByTestId('bank-account');
      await bankAccount.getByRole('button', { name: /Agregar cuenta|Cambiar cuenta/ }).click();
      await bankAccount.getByLabel('Banco').selectOption('Banco Cordillera');
      await bankAccount.getByLabel('Número de cuenta').fill('2401 1223 344');
      await bankAccount.getByLabel('Nombre del titular').fill('Mundo Juguete SAS');
      await bankAccount.getByLabel('Número de documento del titular').fill('900123456');
      await bankAccount.getByRole('button', { name: 'Guardar cuenta' }).click();
      await expect(bankAccount).toContainText('terminada en 3344');

      const withdraw = seller.getByTestId('withdraw');
      await withdraw.getByRole('button', { name: 'Retirar todo' }).click();
      await withdraw.getByRole('button', { name: 'Retirar', exact: true }).click();
      await expect(seller.getByTestId('withdraw-result')).toContainText(
        /a tu cuenta de Banco Cordillera/,
      );
    } finally {
      await restoreClock();
    }
  },
);
