/**
 * User-facing email copy, one template set per site locale (see SITE_LOCALE).
 * Only es-CO exists today; a new locale must implement every template.
 * Developer-only emails (POST /system/test-email) stay in English.
 */
export const LOCALES = ['es-CO'] as const;
export type Locale = (typeof LOCALES)[number];

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailTemplates {
  verifyEmail(input: { name: string; url: string }): RenderedEmail;
  resetPassword(input: { name: string; url: string }): RenderedEmail;
  purchaseConfirmed(input: {
    name: string;
    title: string;
    quantity: number;
    amount: string;
    sellerNickname: string | undefined;
    orderId: string;
  }): RenderedEmail;
  youSold(input: {
    name: string;
    title: string;
    quantity: number;
    amount: string;
    buyerNickname: string | undefined;
    orderId: string;
  }): RenderedEmail;
}

const esCO: EmailTemplates = {
  verifyEmail: ({ name, url }) => ({
    subject: 'Verifica tu cuenta de MercadoRestringido',
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Confirma tu e-mail para poder comprar: <a href="${url}">${url}</a></p><p>Si no creaste una cuenta, ignora este mensaje.</p>`,
    text: `Confirma tu e-mail: ${url}`,
  }),
  resetPassword: ({ name, url }) => ({
    subject: 'Restablece tu contraseña de MercadoRestringido',
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Elige una contraseña nueva: <a href="${url}">${url}</a></p><p>Si no lo pediste, ignora este mensaje.</p>`,
    text: `Elige una contraseña nueva: ${url}`,
  }),
  purchaseConfirmed: ({ name, title, quantity, amount, sellerNickname, orderId }) => ({
    subject: `Tu compra está confirmada: ${title}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Recibimos tu pago de <strong>${amount}</strong> por ${quantity} × ${escapeHtml(title)}.</p><p>Vendedor: ${escapeHtml(sellerNickname ?? 'el vendedor')}. Pedido <code>${orderId}</code>.</p>`,
    text: `Recibimos tu pago de ${amount} por ${quantity} x ${title}. Pedido ${orderId}.`,
  }),
  youSold: ({ name, title, quantity, amount, buyerNickname, orderId }) => ({
    subject: `¡Vendiste! ${title}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(buyerNickname ?? 'Un comprador')} compró ${quantity} × ${escapeHtml(title)} por <strong>${amount}</strong>.</p><p>Pedido <code>${orderId}</code>.</p>`,
    text: `${buyerNickname ?? 'Un comprador'} compró ${quantity} x ${title} por ${amount}. Pedido ${orderId}.`,
  }),
};

const TEMPLATES: Record<Locale, EmailTemplates> = { 'es-CO': esCO };

export function emailTemplates(locale: Locale): EmailTemplates {
  return TEMPLATES[locale];
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
