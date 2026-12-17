import type { Locale } from './emails.js';

/** Copy of the documents users download (shipping label), one set per site locale. */
export interface DocumentTexts {
  label: {
    title: string;
    simulated: string;
    from: string;
    noOrigin: string;
    to: string;
    phone: string;
    contents: string;
    more(count: number): string;
    dispatchBefore: string;
    day(date: Date): string;
  };
}

const esCO: DocumentTexts = {
  label: {
    title: 'Etiqueta de envío',
    simulated: 'Envío simulado: esta etiqueta no sirve para una transportadora real.',
    from: 'REMITE',
    noOrigin: 'Bogotá D.C. (sin dirección registrada)',
    to: 'ENTREGAR A',
    phone: 'Tel.',
    contents: 'CONTENIDO',
    more: (count) => `y ${count} producto(s) más`,
    dispatchBefore: 'Despachar a más tardar el',
    day: (date) =>
      new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeZone: 'America/Bogota' }).format(
        date,
      ),
  },
};

const TEXTS: Record<Locale, DocumentTexts> = { 'es-CO': esCO };

export function documentTexts(locale: Locale): DocumentTexts {
  return TEXTS[locale];
}
