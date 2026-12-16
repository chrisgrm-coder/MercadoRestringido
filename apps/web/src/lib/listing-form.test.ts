import { describe, expect, it } from 'vitest';
import { addValue, combinations, comboKey, move, parseUnits, pesosToMinor } from './listing-form';

describe('combinations', () => {
  it(
    'crosses the values of every attribute that has some',
    {
      meta: {
        validates:
          'Al elegir colores y tallas, el formulario genera todas las combinaciones posibles.',
      },
    },
    () => {
      const result = combinations([
        { attributeId: 'color', values: ['Negro', 'Blanco'] },
        { attributeId: 'size', values: ['40'] },
        { attributeId: 'material', values: [] },
      ]);
      expect(result.map(comboKey)).toEqual(['color=Negro|size=40', 'color=Blanco|size=40']);
    },
  );

  it(
    'gives no combinations when no attribute has values',
    { meta: { validates: 'Si no se eligió ningún valor, el formulario no genera combinaciones.' } },
    () => {
      expect(combinations([{ attributeId: 'color', values: [] }])).toEqual([]);
    },
  );
});

describe('pesosToMinor', () => {
  it(
    'reads Colombian amounts as whole pesos',
    {
      meta: {
        validates:
          'El vendedor puede escribir el precio con puntos o espacios; se rechazan cero, centavos y vacío.',
      },
    },
    () => {
      expect(pesosToMinor('129.900')).toBe('12990000');
      expect(pesosToMinor('$ 1 299 900')).toBe('129990000');
      expect(pesosToMinor('0')).toBeNull();
      expect(pesosToMinor('12,5')).toBeNull();
      expect(pesosToMinor('')).toBeNull();
    },
  );
});

describe('parseUnits', () => {
  it(
    'accepts whole units only',
    { meta: { validates: 'El stock debe ser un número entero y dentro del máximo permitido.' } },
    () => {
      expect(parseUnits(' 12 ')).toBe(12);
      expect(parseUnits('0')).toBe(0);
      expect(parseUnits('1.5')).toBeNull();
      expect(parseUnits('100000')).toBeNull();
    },
  );
});

describe('addValue and move', () => {
  it(
    'skips repeated values, ignoring case and accents',
    {
      meta: {
        validates: 'No se agrega dos veces la misma opción aunque cambien mayúsculas o tildes.',
      },
    },
    () => {
      expect(addValue(['Azul'], ' azul ')).toEqual(['Azul']);
      expect(addValue(['Azul'], 'Café')).toEqual(['Azul', 'Café']);
      expect(addValue(['Café'], 'cafe')).toEqual(['Café']);
    },
  );

  it(
    'moves an item one place and stops at the ends',
    {
      meta: {
        validates:
          'El vendedor puede reordenar elementos de la lista de a un puesto, sin salirse de los extremos.',
      },
    },
    () => {
      expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
      expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    },
  );
});
