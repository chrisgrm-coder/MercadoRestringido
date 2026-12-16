import { type Page, expect, test } from '@playwright/test';

// Demo data (pnpm bootstrap): "Tenis de lona blancos clásicos" is sold by seller3 (SPORT_LAB).
const LISTING = '/listing/00000000-0000-7000-8000-000000000038';
const PASSWORD = 'Password123!';

async function signIn(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test(
  'a buyer asks, the seller answers from the inbox and the answer is public',
  {
    annotation: {
      type: 'validates',
      description:
        'Un comprador pregunta, el vendedor responde desde su cuenta y la respuesta queda visible en el producto.',
    },
  },
  async ({ page, browser }) => {
    // Letters only: digits could look like a phone number to the moderation.
    const tag = Math.random()
      .toString(36)
      .replace(/[^a-z]/g, '')
      .slice(0, 6);
    const question = `¿Vienen en horma ancha? (${tag})`;

    // Guests can type, but sending asks them to sign in and brings them back.
    await page.goto(LISTING);
    const qa = page.locator('#questions');
    await qa.getByPlaceholder('Escribe tu pregunta…').fill(question);
    await qa.getByRole('button', { name: 'Preguntar' }).click();
    await expect(page).toHaveURL(/\/login\?next=.*questions/);

    await signIn(page, 'buyer@demo.local', LISTING);

    // Contact details are refused with a clear message.
    await qa.getByPlaceholder('Escribe tu pregunta…').fill('Escríbeme al 300 123 4567');
    await qa.getByRole('button', { name: 'Preguntar' }).click();
    await expect(qa.getByRole('alert')).toContainText('No incluyas datos de contacto');

    await qa.getByPlaceholder('Escribe tu pregunta…').fill(question);
    await qa.getByRole('button', { name: 'Preguntar' }).click();
    await expect(qa.getByText('le avisamos al vendedor')).toBeVisible();
    await expect(page.getByTestId('question-list').getByText(question)).toBeVisible();

    // The seller answers from "Preguntas".
    const sellerContext = await browser.newContext();
    const sellerPage = await sellerContext.newPage();
    await signIn(sellerPage, 'seller3@demo.local', '/account/questions');
    const card = sellerPage.getByTestId('received-question').filter({ hasText: question });
    await card.getByPlaceholder('Escribe tu respuesta…').fill('Sí, la horma es ancha y cómoda.');
    await card.getByRole('button', { name: 'Responder' }).click();
    await expect(card).toHaveCount(0); // answered: it leaves the "unanswered" tab
    await sellerContext.close();

    await page.reload();
    const answered = page.getByTestId('question-list').locator('li').filter({ hasText: question });
    await expect(answered).toContainText('Sí, la horma es ancha y cómoda.');
  },
);
