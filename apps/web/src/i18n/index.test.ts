import { OrderStatusSchema } from '@mr/contracts';
import { describe, expect, it } from 'vitest';
import { errorMessage, fill, getDictionary, plural } from './index';

/** Problem codes the API can return to the storefront (DomainProblem + filter codes). */
const API_CODES = [
  'out_of_stock',
  'email_not_verified',
  'cannot_buy_own_listing',
  'listing_unavailable',
  'listing_not_found',
  'address_limit',
  'address_not_found',
  'order_not_found',
  'order_not_payable',
  'order_already_paid',
  'psp_unavailable',
  'idempotency_key_required',
  'order_already_shipped',
  'shipment_not_found',
  'shipment_cancelled',
  'label_not_printed',
  'label_not_available',
  'idempotency_key_reused',
  'validation_failed',
  'unique_violation',
  'not_found',
  'contact_info_not_allowed',
  'cannot_ask_own_listing',
  'too_many_questions',
  'question_not_found',
  'question_already_answered',
  'variation_required',
  'variation_not_found',
  'search_unavailable',
  'cart_full',
  'cart_quantity_limit',
  'cart_item_not_found',
  'cart_empty',
  'cart_needs_review',
  'purchase_not_found',
  'checkout_expired',
  'payment_in_progress',
  'installments_not_available',
  'order_not_cancellable',
  'invalid_cancel_reason',
];

describe('es-CO dictionary', () => {
  const t = getDictionary('es-CO');

  it(
    'translates every API problem code',
    {
      meta: {
        validates:
          'Los errores conocidos del sistema tienen un mensaje en español para el usuario.',
      },
    },
    () => {
      const missing = API_CODES.filter((code) => !t.errors.codes[code]);
      expect(missing).toEqual([]);
    },
  );

  it(
    'translates every order status',
    { meta: { validates: 'Todos los estados de un pedido tienen su texto en español.' } },
    () => {
      expect(Object.keys(t.account.status).sort()).toEqual([...OrderStatusSchema.options].sort());
    },
  );
});

describe('helpers', () => {
  it(
    'fills placeholders and keeps unknown ones',
    {
      meta: {
        validates:
          'Los textos con datos variables, como "Página 2 de 5", se completan correctamente.',
      },
    },
    () => {
      expect(fill('Página {page} de {total}', { page: 2, total: 5 })).toBe('Página 2 de 5');
      expect(fill('Hola {name}', {})).toBe('Hola {name}');
    },
  );

  it(
    'picks singular or plural',
    {
      meta: {
        validates:
          'Los textos usan singular o plural según la cantidad: "1 resultado", "3 resultados".',
      },
    },
    () => {
      expect(plural(1, '{count} resultado', '{count} resultados')).toBe('1 resultado');
      expect(plural(3, '{count} resultado', '{count} resultados')).toBe('3 resultados');
    },
  );

  it(
    'maps errors by code, never showing the English detail',
    {
      meta: {
        validates:
          'El usuario siempre ve los errores en español, nunca el detalle técnico en inglés.',
      },
    },
    () => {
      expect(errorMessage({ code: 'out_of_stock' })).toBe(
        'No hay stock suficiente para la cantidad elegida.',
      );
      expect(errorMessage({ code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 })).toBe(
        'E-mail o contraseña incorrectos.',
      );
      expect(errorMessage({ status: 401 })).toBe('Ingresa a tu cuenta para continuar.');
      expect(errorMessage({ code: 'something_new' })).toBe('Algo salió mal. Intenta de nuevo.');
    },
  );
});
