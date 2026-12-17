import bwipjs from 'bwip-js/node';
import PDFDocument from 'pdfkit';
import { documentTexts } from '../../../shared/i18n/documents.js';
import type { Locale } from '../../../shared/i18n/emails.js';

interface LabelAddress {
  contactName: string;
  contactPhone: string;
  streetName: string;
  streetNumber: string;
  apartment?: string | undefined;
  references?: string | undefined;
  city: string;
  state: string;
}

export interface LabelData {
  trackingNumber: string;
  sellerNickname: string;
  origin: LabelAddress | null;
  destination: LabelAddress;
  items: { title: string; quantity: number }[];
  handlingDeadline: Date;
}

const MM = 72 / 25.4;
const WIDTH = 100 * MM;
const HEIGHT = 150 * MM;
const MARGIN = 6 * MM;
const INNER = WIDTH - 2 * MARGIN;
/** Lines of contents that fit; the rest is summed up. */
const MAX_ITEMS = 4;

/** A 100 × 150 mm shipping label, the usual size of thermal printers, drawn locally. */
export async function renderLabel(locale: Locale, data: LabelData): Promise<Buffer> {
  const t = documentTexts(locale).label;
  const [barcode, qr] = await Promise.all([
    bwipjs.toBuffer({ bcid: 'code128', text: data.trackingNumber, scale: 4, height: 18 }),
    bwipjs.toBuffer({ bcid: 'qrcode', text: data.trackingNumber, scale: 6 }),
  ]);

  const doc = new PDFDocument({
    size: [WIDTH, HEIGHT],
    margin: 0,
    info: { Title: `${t.title} ${data.trackingNumber}`, Author: 'MercadoRestringido' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  /** One line of text, cut with an ellipsis if it does not fit. */
  const line = (text: string, y: number, size: number, bold = false, width = INNER) =>
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(size)
      .text(text, MARGIN, y, { width, height: size * 1.2, lineBreak: true, ellipsis: true });
  /** The largest size, down to 7, at which the text fits in one line: names are not cut. */
  const fitted = (text: string, y: number, size: number, bold: boolean, width: number) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica');
    let best = size;
    while (best > 7 && doc.fontSize(best).widthOfString(text) > width) best -= 0.5;
    line(text, y + (size - best) / 2, best, bold, width);
  };
  const rule = (y: number) =>
    doc
      .moveTo(MARGIN, y)
      .lineTo(WIDTH - MARGIN, y)
      .lineWidth(1)
      .stroke();

  line('MercadoRestringido', 16, 14, true);
  line(t.simulated, 33, 7);
  rule(46);

  line(t.from, 52, 7, true);
  line(data.sellerNickname, 62, 9, true);
  line(data.origin ? streetOf(data.origin) : t.noOrigin, 74, 8);
  if (data.origin) line(`${data.origin.city}, ${data.origin.state}`, 85, 8);
  rule(99);

  const beside = INNER - 78;
  const to = data.destination;
  line(t.to, 105, 7, true);
  fitted(to.contactName, 116, 13, true, beside);
  fitted(streetOf(to), 134, 10, false, beside);
  if (to.references) fitted(to.references, 148, 9, false, beside);
  fitted(`${to.city}, ${to.state}`, 162, 12, true, beside);
  line(`${t.phone} ${to.contactPhone}`, 180, 9, false, beside);
  doc.image(qr, WIDTH - MARGIN - 70, 108, { width: 70, height: 70 });
  rule(198);

  doc.image(barcode, MARGIN, 208, { width: INNER, height: 70 });
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(data.trackingNumber, MARGIN, 284, { width: INNER, align: 'center' });
  rule(306);

  line(t.contents, 312, 7, true);
  data.items.slice(0, MAX_ITEMS).forEach((item, i) => {
    line(`${item.quantity} × ${item.title}`, 323 + i * 12, 8.5);
  });
  if (data.items.length > MAX_ITEMS) {
    line(t.more(data.items.length - MAX_ITEMS), 323 + MAX_ITEMS * 12, 8.5);
  }
  rule(388);
  line(`${t.dispatchBefore} ${t.day(data.handlingDeadline)}`, 395, 9, true);

  doc.end();
  return done;
}

function streetOf(address: LabelAddress): string {
  return [`${address.streetName} ${address.streetNumber}`, address.apartment]
    .filter(Boolean)
    .join(', ');
}
