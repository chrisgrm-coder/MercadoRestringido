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

interface PackageEmail {
  name: string;
  items: { title: string; quantity: number }[];
  trackingNumber: string;
  /** The order's page, with the tracking. */
  url: string;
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
    cancelledBy: 'buyer' | 'seller' | 'system';
    orderId: string;
  }): RenderedEmail;
  /** To the seller, when the buyer cancels or the dispatch never happened. */
  saleCancelled(input: {
    name: string;
    title: string;
    quantity: number;
    buyerNickname: string | undefined;
    cancelledBy: 'buyer' | 'system';
    orderId: string;
  }): RenderedEmail;
  /** To the seller, when a sale's money becomes available. */
  moneyReleased(input: {
    name: string;
    amount: string;
    description: string;
    url: string;
  }): RenderedEmail;
  /** To the seller, when their bank takes the money or sends it back. */
  withdrawalPaid(input: WithdrawalEmail): RenderedEmail;
  withdrawalRejected(input: WithdrawalEmail): RenderedEmail;
  packageShipped(input: PackageEmail & { estimatedDelivery: Date }): RenderedEmail;
  packageDelivered(input: PackageEmail): RenderedEmail;
  /** To the other side of a pack, for each post-sale message. */
  messageReceived(input: {
    name: string;
    senderNickname: string | null;
    from: 'buyer' | 'seller';
    title: string;
    text: string;
    url: string;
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

export interface WithdrawalEmail {
  name: string;
  amount: string;
  bank: string;
  lastFour: string;
  url: string;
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
  orderRefunded: ({ name, title, amount, sellerNickname, cancelledBy, orderId }) => {
    const seller = sellerNickname ?? 'El vendedor';
    const what =
      cancelledBy === 'buyer'
        ? `Cancelamos tu compra de ${title}`
        : cancelledBy === 'system'
          ? `${seller} no despachó ${title} a tiempo, así que cancelamos la compra`
          : `${seller} canceló la venta de ${title}`;
    return {
      subject: `Te devolvimos el dinero de ${title}`,
      html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(what)} y te devolvimos <strong>${amount}</strong> a la tarjeta con la que pagaste. Según tu banco, puede tardar unos días en verse.</p><p>Pedido <code>${orderId}</code>.</p>`,
      text: `${what} y te devolvimos ${amount} a tu tarjeta. Pedido ${orderId}.`,
    };
  },
  saleCancelled: ({ name, title, quantity, buyerNickname, cancelledBy, orderId }) => {
    if (cancelledBy === 'system') {
      return {
        subject: `Cancelamos tu venta de ${title}: no la despachaste`,
        html: `<p>Hola, ${escapeHtml(name)}:</p><p>Se venció el plazo para despachar <strong>${quantity} × ${escapeHtml(title)}</strong>, así que cancelamos la venta y le devolvimos el dinero al comprador. <strong>No envíes el paquete.</strong></p><p>Las unidades volvieron a tu publicación. Si ya no tienes el producto, actualiza tu stock.</p><p>Pedido <code>${orderId}</code>.</p>`,
        text: `Se venció el plazo para despachar ${quantity} × ${title}, así que cancelamos la venta. No envíes el paquete. Pedido ${orderId}.`,
      };
    }
    const what = `${buyerNickname ?? 'El comprador'} canceló la compra de ${quantity} × ${title}`;
    return {
      subject: `No despaches: cancelaron la compra de ${title}`,
      html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(what)} antes de que la despacharas. <strong>No la incluyas en el paquete.</strong></p><p>Las unidades volvieron a tu publicación y no te cobramos el cargo por venta.</p><p>Pedido <code>${orderId}</code>.</p>`,
      text: `${what}. No la despaches: las unidades volvieron a tu publicación. Pedido ${orderId}.`,
    };
  },
  moneyReleased: ({ name, amount, description, url }) => ({
    subject: `Ya puedes usar ${amount} de tu venta`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Liberamos <strong>${amount}</strong> de la venta de ${escapeHtml(description)}. Ya está en tu saldo disponible y puedes retirarlo.</p><p>Mira tu dinero: <a href="${url}">${url}</a></p>`,
    text: `Liberamos ${amount} de la venta de ${description}. Ya puedes retirarlo: ${url}`,
  }),
  withdrawalPaid: ({ name, amount, bank, lastFour, url }) => ({
    subject: `Tu retiro de ${amount} ya está en tu cuenta`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Enviamos <strong>${amount}</strong> a tu cuenta de ${escapeHtml(bank)} terminada en ${lastFour}.</p><p>Mira tus movimientos: <a href="${url}">${url}</a></p>`,
    text: `Enviamos ${amount} a tu cuenta de ${bank} terminada en ${lastFour}. Movimientos: ${url}`,
  }),
  withdrawalRejected: ({ name, amount, bank, lastFour, url }) => ({
    subject: `No pudimos enviar tu retiro de ${amount}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(bank)} rechazó el retiro de <strong>${amount}</strong> a la cuenta terminada en ${lastFour}. El dinero ya volvió a tu saldo disponible.</p><p>Revisa los datos de tu cuenta e intenta de nuevo: <a href="${url}">${url}</a></p>`,
    text: `${bank} rechazó el retiro de ${amount} a la cuenta terminada en ${lastFour}. El dinero volvió a tu saldo disponible. Revisa tu cuenta: ${url}`,
  }),
  packageShipped: ({ name, items, trackingNumber, estimatedDelivery, url }) => {
    const day = new Intl.DateTimeFormat('es-CO', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'America/Bogota',
    }).format(estimatedDelivery);
    return {
      subject: `Tu compra está en camino: ${packageTitle(items)}`,
      html: `<p>Hola, ${escapeHtml(name)}:</p><p>El vendedor despachó tu paquete:</p>${itemList(items)}<p>Llega el <strong>${day}</strong>. Número de seguimiento: <code>${trackingNumber}</code>.</p><p>Síguelo aquí: <a href="${url}">${url}</a></p>`,
      text: `Tu paquete está en camino y llega el ${day}. Seguimiento ${trackingNumber}: ${url}`,
    };
  },
  packageDelivered: ({ name, items, trackingNumber, url }) => ({
    subject: `Entregamos tu compra: ${packageTitle(items)}`,
    html: `<p>Hola, ${escapeHtml(name)}:</p><p>Entregamos tu paquete <code>${trackingNumber}</code>:</p>${itemList(items)}<p>Mira el detalle: <a href="${url}">${url}</a></p>`,
    text: `Entregamos tu paquete ${trackingNumber}. Detalle: ${url}`,
  }),
  messageReceived: ({ name, senderNickname, from, title, text, url }) => {
    const who = senderNickname ?? (from === 'buyer' ? 'El comprador' : 'El vendedor');
    return {
      subject: `Tienes un mensaje sobre ${title}`,
      html: `<p>Hola, ${escapeHtml(name)}:</p><p>${escapeHtml(who)} te escribió sobre <strong>${escapeHtml(title)}</strong>:</p><blockquote>${escapeHtml(text)}</blockquote><p>Respóndele aquí: <a href="${url}">${url}</a></p>`,
      text: `${who} te escribió sobre ${title}: "${text}". Responde en ${url}`,
    };
  },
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

function packageTitle(items: { title: string }[]): string {
  return items.length === 1 ? items[0]!.title : `${items.length} productos`;
}

function itemList(items: { title: string; quantity: number }[]): string {
  return `<ul>${items.map((item) => `<li>${item.quantity} × ${escapeHtml(item.title)}</li>`).join('')}</ul>`;
}

const TEMPLATES: Record<Locale, EmailTemplates> = { 'es-CO': esCO };

export function emailTemplates(locale: Locale): EmailTemplates {
  return TEMPLATES[locale];
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
