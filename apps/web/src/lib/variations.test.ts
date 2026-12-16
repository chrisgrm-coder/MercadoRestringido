import type { VariationDto } from '@mr/contracts';
import { describe, expect, it } from 'vitest';
import {
  choose,
  existsInStock,
  initialSelection,
  isAvailable,
  selectedVariation,
} from './variations';

const variation = (id: string, color: string, size: string, stock: number): VariationDto => ({
  id,
  combination: [
    { attributeId: 'color', value: color },
    { attributeId: 'size', value: size },
  ],
  availableQuantity: stock,
  pictureUrl: null,
});

const VARIATIONS = [
  variation('a', 'Negro', '40', 0),
  variation('b', 'Negro', '41', 2),
  variation('c', 'Blanco', '40', 1),
  variation('d', 'Rojo', '42', 0),
];

describe('variation picker', () => {
  it(
    'starts on the first variation in stock',
    {
      meta: {
        validates:
          'La página del producto abre con la primera variante que tiene stock ya seleccionada.',
      },
    },
    () => {
      expect(initialSelection(VARIATIONS)).toEqual({ color: 'Negro', size: '41' });
      expect(initialSelection([])).toEqual({});
    },
  );

  it(
    'finds the chosen variation',
    {
      meta: {
        validates:
          'Al elegir color y talla se identifica la variante exacta; si falta una opción, ninguna.',
      },
    },
    () => {
      expect(selectedVariation(VARIATIONS, { color: 'Blanco', size: '40' })?.id).toBe('c');
      expect(selectedVariation(VARIATIONS, { color: 'Blanco' })).toBeUndefined();
    },
  );

  it(
    'knows which values can be bought with the other choices',
    {
      meta: {
        validates:
          'Se distingue qué opciones se pueden comprar según lo ya elegido y cuáles están agotadas.',
      },
    },
    () => {
      const selection = { color: 'Negro', size: '41' };
      expect(isAvailable(VARIATIONS, selection, 'size', '40')).toBe(false);
      expect(isAvailable(VARIATIONS, selection, 'color', 'Blanco')).toBe(false);
      expect(existsInStock(VARIATIONS, 'color', 'Blanco')).toBe(true);
      expect(existsInStock(VARIATIONS, 'color', 'Rojo')).toBe(false);
    },
  );

  it(
    'moves the other attributes when a choice breaks the combination',
    {
      meta: {
        validates:
          'Si el color elegido no tiene la talla actual, se pasa a una talla disponible en ese color.',
      },
    },
    () => {
      expect(choose(VARIATIONS, { color: 'Negro', size: '41' }, 'color', 'Blanco')).toEqual({
        color: 'Blanco',
        size: '40',
      });
      expect(choose(VARIATIONS, { color: 'Blanco', size: '40' }, 'color', 'Negro')).toEqual({
        color: 'Negro',
        size: '41',
      });
    },
  );
});
