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
    items: { title: string; quantity: number; sellerNickname: string | undefined }[];
    amount: string;
    purchaseId: string;
  }): RenderedEmail;
  youSold(input: {
    name: string;
    title: string;
    quantity: number;
    amount: string;
    buyerNickname: string | undefined;
    orderId: string;
  }): RenderedEmail;
  orderRefunded(input: {
    name: string;
    title: string;
    amount: string;
    sellerNickname: string | undefined;
    orderId: string;
  }): RenderedEmail;
  questionReceived(input: {
    name: string;
    listingTitle: string;
    question: string;
    url: string;
  }): RenderedEmail;
  questionAnswered(input: {
    name: string;
    listingTitle: string;
    question: string;
    answer: string;
    url: string;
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
  purchaseConfirmed: ({ name, items, amount, purchaseId }) => ({
    subject:
      items.length === 1
        ? `Tu compra está confirmada: ${items[0]!.title}`
        : `Tu compra está confirmada: ${items.length} productos`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Recibimos tu pago de <strong>${amount}</strong> por:</p><ul>${items
      .map(
        (item) =>
          `<li>${item.quantity} × ${escapeHtml(item.title)} (vendedor: ${escapeHtml(item.sellerNickname ?? 'el vendedor')})</li>`,
      )
      .join('')}</ul><p>Compra <code>${purchaseId}</code>.</p>`,
    text: `Recibimos tu pago de ${amount} por: ${items
      .map((item) => `${item.quantity} x ${item.title}`)
      .join('; ')}. Compra ${purchaseId}.`,
  }),
  youSold: ({ name, title, quantity, amount, buyerNickname, orderId }) => ({
    subject: `¡Vendiste! ${title}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(buyerNickname ?? 'Un comprador')} compró ${quantity} × ${escapeHtml(title)} por <strong>${amount}</strong>.</p><p>Pedido <code>${orderId}</code>.</p>`,
    text: `${buyerNickname ?? 'Un comprador'} compró ${quantity} x ${title} por ${amount}. Pedido ${orderId}.`,
  }),
  orderRefunded: ({ name, title, amount, sellerNickname, orderId }) => ({
    subject: `Te devolvimos el dinero de ${title}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(sellerNickname ?? 'El vendedor')} canceló la venta de <strong>${escapeHtml(title)}</strong> y te devolvimos <strong>${amount}</strong> a la tarjeta con la que pagaste. Según tu banco, puede tardar unos días en verse.</p><p>Pedido <code>${orderId}</code>.</p>`,
    text: `${sellerNickname ?? 'El vendedor'} canceló la venta de ${title} y te devolvimos ${amount} a tu tarjeta. Pedido ${orderId}.`,
  }),
  questionReceived: ({ name, listingTitle, question, url }) => ({
    subject: `Te preguntaron en ${listingTitle}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Tienes una pregunta nueva en <strong>${escapeHtml(listingTitle)}</strong>:</p><blockquote>${escapeHtml(question)}</blockquote><p>Respóndela pronto: <a href="${url}">${url}</a></p>`,
    text: `Te preguntaron en ${listingTitle}: "${question}". Responde en ${url}`,
  }),
  questionAnswered: ({ name, listingTitle, question, answer, url }) => ({
    subject: `Respondieron tu pregunta sobre ${listingTitle}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Preguntaste: <em>${escapeHtml(question)}</em></p><p>El vendedor respondió: <strong>${escapeHtml(answer)}</strong></p><p>Mira la publicación: <a href="${url}">${url}</a></p>`,
    text: `Preguntaste: "${question}". Respuesta: "${answer}". ${url}`,
  }),
};

const TEMPLATES: Record<Locale, EmailTemplates> = { 'es-CO': esCO };

export function emailTemplates(locale: Locale): EmailTemplates {
  return TEMPLATES[locale];
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
