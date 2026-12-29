import { describe, expect, it } from 'vitest';
import { findContactInfo, maskContactInfo } from './contact-info.js';

describe('findContactInfo', () => {
  it.each([
    ['Escríbeme a juan.perez@correo.com', 'email'],
    ['mi correo es juan arroba gmail', 'email'],
    ['Llámame al 300 123 4567', 'phone'],
    ['+57 3001234567 por favor', 'phone'],
    ['fijo 601-234-5678', 'phone'],
    ['marca al 234 5678', 'phone'],
    ['mira https://tienda.example', 'url'],
    ['está en www.otratienda.co', 'url'],
    ['búscame en mitienda.com', 'url'],
    ['¿Me escribes por WhatsApp?', 'social'],
    ['te paso mi insta', 'social'],
  ])(
    'blocks %s',
    {
      meta: {
        validates:
          'Se detectan los textos con datos de contacto (e-mail, teléfono, enlaces o redes) para poder bloquearlos.',
      },
    },
    (text, kind) => {
      expect(findContactInfo(text)).toBe(kind);
    },
  );

  it.each([
    '¿Tienes talla 40, 41 o 42?',
    '¿Viene en 128 GB o 256 GB?',
    '¿Lo dejas en $ 1.299.900?',
    '¿Hacen envíos a Bogotá? Mi código postal es 110111',
    '¿Sirve para el modelo 2024? ¿Cuántos meses de garantía tiene?',
    'Pantalla de 6,5 pulgadas y batería de 5000 mAh',
  ])(
    'allows %s',
    {
      meta: {
        validates:
          'Las preguntas normales con números (tallas, precios, medidas, código postal) no se confunden con datos de contacto.',
      },
    },
    (text) => {
      expect(findContactInfo(text)).toBeNull();
    },
  );
});

describe('maskContactInfo', () => {
  it(
    'hides every contact detail and says so',
    {
      meta: {
        validates:
          'En los mensajes privados, los teléfonos, e-mails, enlaces y redes se ocultan con *** en lugar de rechazar el mensaje.',
      },
    },
    () => {
      expect(
        maskContactInfo('Llámame al 300 123 4567 o escribe a ana@correo.com por WhatsApp'),
      ).toEqual({ text: 'Llámame al *** o escribe a *** por ***', masked: true });
    },
  );

  it(
    'leaves prices and plain text alone',
    {
      meta: {
        validates:
          'Un mensaje sin datos de contacto llega tal cual, aunque tenga precios o números de pedido cortos.',
      },
    },
    () => {
      const text = 'Te lo envío mañana, pagaste $ 1.299.900 por 2 unidades';
      expect(maskContactInfo(text)).toEqual({ text, masked: false });
    },
  );
});
