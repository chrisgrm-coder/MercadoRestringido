import { describe, expect, it } from 'vitest';
import {
  attributeNumber,
  type CategoryAttributeRule,
  checkAttributes,
  checkVariations,
  ListingRuleError,
  nextStatus,
} from './listing-rules.js';

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (error) {
    if (error instanceof ListingRuleError) return error.code;
    throw error;
  }
  return undefined;
};

describe('nextStatus', () => {
  it(
    'pauses, reactivates and closes',
    {
      meta: {
        validates:
          'El vendedor puede pausar, reactivar y finalizar una publicación; repetir la misma acción no causa error.',
      },
    },
    () => {
      expect(nextStatus('active', 'pause', 3)).toBe('paused');
      expect(nextStatus('paused', 'pause', 3)).toBe('paused');
      expect(nextStatus('paused', 'activate', 3)).toBe('active');
      expect(nextStatus('paused', 'close', 3)).toBe('closed');
      expect(nextStatus('closed', 'close', 3)).toBe('closed');
    },
  );

  it(
    'needs stock to activate and never reopens a closed listing',
    {
      meta: {
        validates:
          'No se puede activar una publicación sin stock, y una finalizada no se puede volver a abrir.',
      },
    },
    () => {
      expect(code(() => nextStatus('paused', 'activate', 0))).toBe('no_stock');
      expect(code(() => nextStatus('closed', 'activate', 3))).toBe('listing_closed');
      expect(code(() => nextStatus('closed', 'pause', 3))).toBe('listing_closed');
    },
  );
});

const RULES: CategoryAttributeRule[] = [
  { id: 'brand', name: 'Marca', type: 'text', required: true, isVariation: false },
  { id: 'storage', name: 'Almacenamiento', type: 'number', required: false, isVariation: false },
  { id: 'color', name: 'Color', type: 'text', required: false, isVariation: true },
  { id: 'size', name: 'Talla', type: 'text', required: false, isVariation: true },
];

describe('attributeNumber', () => {
  it(
    'reads the number at the start of a value, or null without one',
    {
      meta: {
        validates:
          'De una característica como "128 GB" se extrae el número 128 para poder comparar; si no hay número, queda vacío.',
      },
    },
    () => {
      expect(attributeNumber('128 GB')).toBe(128);
      expect(attributeNumber('6,5 pulgadas')).toBe(6.5);
      expect(attributeNumber('Grande')).toBeNull();
    },
  );
});

describe('checkAttributes', () => {
  it(
    'keeps valid values and parses numbers',
    {
      meta: {
        validates:
          'Las características válidas se guardan tal como las escribió el vendedor, y las numéricas guardan además su número.',
      },
    },
    () => {
      expect(
        checkAttributes(RULES, [
          { attributeId: 'brand', value: 'Nova' },
          { attributeId: 'storage', value: '128 GB' },
        ]),
      ).toEqual([
        { attributeId: 'brand', value: 'Nova', valueNumber: null },
        { attributeId: 'storage', value: '128 GB', valueNumber: 128 },
      ]);
    },
  );

  it(
    'rejects unknown, variation, repeated, non-numeric and missing required attributes',
    {
      meta: {
        validates:
          'Se rechazan características que no son de la categoría, repetidas, sin número cuando debe llevarlo, o cuando falta una obligatoria.',
      },
    },
    () => {
      const brand = { attributeId: 'brand', value: 'Nova' };
      expect(code(() => checkAttributes(RULES, [brand, { attributeId: 'x', value: '1' }]))).toBe(
        'attribute_not_in_category',
      );
      expect(
        code(() => checkAttributes(RULES, [brand, { attributeId: 'color', value: 'Rojo' }])),
      ).toBe('attribute_not_in_category');
      expect(code(() => checkAttributes(RULES, [brand, brand]))).toBe('duplicate_attribute');
      expect(
        code(() => checkAttributes(RULES, [brand, { attributeId: 'storage', value: 'mucho' }])),
      ).toBe('invalid_attribute_value');
      expect(code(() => checkAttributes(RULES, []))).toBe('attribute_required');
    },
  );
});

describe('checkVariations', () => {
  const variation = (color: string, size: string, availableQuantity = 2) => ({
    combination: [
      { attributeId: 'size', value: size },
      { attributeId: 'color', value: color },
    ],
    availableQuantity,
  });

  it(
    'orders each combination like the category and computes its key',
    {
      meta: {
        validates:
          'Las combinaciones como color y talla se ordenan siempre igual, para reconocer cada variante sin importar cómo se escribió.',
      },
    },
    () => {
      const [first] = checkVariations(RULES, [variation('Negro', '40'), variation('Negro', '41')]);
      expect(first).toEqual({
        combination: [
          { attributeId: 'color', value: 'Negro' },
          { attributeId: 'size', value: '40' },
        ],
        combinationKey: 'color=negro|size=40',
        availableQuantity: 2,
        pictureUrl: null,
      });
    },
  );

  it(
    'rejects duplicates, mixed dimensions, foreign attributes and no stock at all',
    {
      meta: {
        validates:
          'Se rechazan variantes repetidas, con distintos tipos de opciones entre sí, con opciones ajenas a la categoría o todas sin stock.',
      },
    },
    () => {
      expect(
        code(() => checkVariations(RULES, [variation('Negro', '40'), variation('negro', '40')])),
      ).toBe('duplicate_variation');
      expect(
        code(() =>
          checkVariations(RULES, [
            variation('Negro', '40'),
            { combination: [{ attributeId: 'color', value: 'Rojo' }], availableQuantity: 1 },
          ]),
        ),
      ).toBe('inconsistent_variations');
      expect(
        code(() =>
          checkVariations(RULES, [
            { combination: [{ attributeId: 'brand', value: 'Nova' }], availableQuantity: 1 },
          ]),
        ),
      ).toBe('attribute_not_in_category');
      expect(code(() => checkVariations(RULES, [variation('Negro', '40', 0)]))).toBe(
        'stock_required',
      );
    },
  );
});
