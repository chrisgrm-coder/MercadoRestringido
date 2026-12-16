import { describe, expect, it } from 'vitest';
import {
  clearFilters,
  parseSearchState,
  searchHref,
  toQuery,
  withAttr,
  without,
} from './search-params';

describe('parseSearchState', () => {
  it(
    'reads every filter and ignores malformed values',
    {
      meta: {
        validates:
          'La búsqueda entiende los filtros de la dirección web e ignora los que están mal escritos.',
      },
    },
    () => {
      const state = parseSearchState({
        q: ' tenis ',
        category: 'shoes',
        sort: 'bogus',
        page: '-3',
        priceMin: '$ 50.000',
        priceMax: 'abc',
        discount: '1',
        attr: ['brand:Nova', 'nocolon', 'size:40', 'brand:Kora'],
      });
      expect(state).toEqual({
        q: 'tenis',
        category: 'shoes',
        sort: 'relevance',
        page: 1,
        priceMin: 50_000,
        priceMax: undefined,
        condition: undefined,
        shipping: undefined,
        discount: true,
        // One value per attribute: the last one wins.
        attr: ['brand:Kora', 'size:40'],
      });
    },
  );
});

describe('links', () => {
  const state = parseSearchState({ q: 'tenis', sort: 'price_asc', page: '3', attr: 'size:40' });

  it(
    'keeps the state and goes back to page 1 on a change',
    {
      meta: {
        validates: 'Al cambiar un filtro se conservan los demás y se vuelve a la primera página.',
      },
    },
    () => {
      expect(searchHref(state, { condition: 'new' })).toBe(
        '/search?q=tenis&condition=new&attr=size%3A40&sort=price_asc',
      );
    },
  );

  it(
    'replaces the value of an attribute already filtered',
    {
      meta: {
        validates: 'Elegir otro valor del mismo filtro, como otra talla, reemplaza el anterior.',
      },
    },
    () => {
      expect(withAttr(state, 'size', '41')).toEqual({ attr: ['size:41'] });
    },
  );

  it(
    'removes a chip and clears all filters but the text',
    {
      meta: {
        validates: 'Se puede quitar un filtro o todos a la vez sin perder el texto buscado.',
      },
    },
    () => {
      expect(without(state, { param: 'attr', value: 'size:40', label: '40' })).toEqual({
        attr: [],
      });
      expect(without(state, { param: 'price', value: '1-2', label: null })).toEqual({
        priceMin: undefined,
        priceMax: undefined,
      });
      expect(searchHref(state, clearFilters())).toBe('/search?q=tenis&sort=price_asc');
    },
  );

  it(
    'adds paging for the API',
    {
      meta: {
        validates: 'La página de búsqueda pide los productos por tandas de tamaño definido.',
      },
    },
    () => {
      expect(toQuery(parseSearchState({}), { limit: '24' })).toBe('limit=24');
    },
  );
});
