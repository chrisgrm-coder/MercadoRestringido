import { describe, expect, it } from 'vitest';
import { attrField, meiliFilter, meiliSort, quote } from './meili-query.js';
import { searchWords, searchableText } from './postgres.search-index.js';

describe('quote', () => {
  it(
    'escapes quotes and backslashes',
    {
      meta: {
        validates:
          'Las comillas y barras en un valor de búsqueda se tratan como texto y no alteran la consulta.',
      },
    },
    () => {
      expect(quote('Nova "Pro" \\ 2')).toBe('"Nova \\"Pro\\" \\\\ 2"');
    },
  );
});

describe('meiliFilter', () => {
  it(
    'turns every filter and the price range into AND-ed expressions',
    {
      meta: {
        validates:
          'Todos los filtros elegidos por el comprador se aplican a la vez sobre los resultados.',
      },
    },
    () => {
      expect(
        meiliFilter(
          {
            categoryId: 'tenis',
            sellerId: 'seller-1',
            priceMin: 10_000,
            priceMax: 90_000,
            condition: 'new',
            freeShipping: true,
            discount: true,
            attrs: [{ id: 'brand', value: 'Nova' }],
          },
          { min: null, max: 50_000 },
        ),
      ).toEqual([
        'categoryIds = "tenis"',
        'sellerId = "seller-1"',
        'price >= 10000',
        'price <= 90000',
        'condition = "new"',
        'freeShipping = true',
        'hasDiscount = true',
        'attrs.brand = "Nova"',
        'price <= 50000',
      ]);
    },
  );

  it(
    'builds no expressions when no filter is set',
    { meta: { validates: 'Sin filtros elegidos, la búsqueda no descarta ningún producto.' } },
    () => {
      expect(meiliFilter({ attrs: [] })).toEqual([]);
    },
  );
});

describe('meiliSort', () => {
  it(
    'leaves relevance to the ranking rules',
    {
      meta: {
        validates:
          'Ordenar por precio o por más reciente usa ese criterio; "más relevantes" usa el orden propio del buscador.',
      },
    },
    () => {
      expect(meiliSort('relevance')).toBeUndefined();
      expect(meiliSort('price_asc')).toEqual(['price:asc']);
      expect(meiliSort('newest')).toEqual(['listedAt:desc']);
    },
  );
});

describe('attrField', () => {
  it(
    'rejects ids that could inject filter syntax',
    {
      meta: {
        validates:
          'Un filtro manipulado en la dirección web no puede alterar la consulta al buscador.',
      },
    },
    () => {
      expect(attrField('screen_size')).toBe('screen_size');
      expect(() => attrField('brand = "x" OR price')).toThrow();
    },
  );
});

describe('searchWords', () => {
  it(
    'splits on punctuation and drops accents and case',
    {
      meta: {
        validates: 'La búsqueda entiende el texto sin importar signos, tildes ni mayúsculas.',
      },
    },
    () => {
      expect(searchWords('Tenis-Running  NOVÁ, 42"')).toEqual(['tenis', 'running', 'nova', '42']);
    },
  );

  it(
    'builds the searchable text from title, brand and categories',
    {
      meta: {
        validates: 'Un producto se puede encontrar por su título, su marca o sus categorías.',
      },
    },
    () => {
      expect(
        searchableText({
          title: 'Teléfono X',
          brand: 'Nova',
          categoryNames: ['Celulares', 'Tecnología'],
        } as never),
      ).toBe('telefono x nova celulares tecnologia');
    },
  );
});
