import type { CategoryAttributesDto } from '@mr/contracts';
import { describe, expect, it } from 'vitest';
import {
  type Draft,
  EMPTY_DRAFT,
  toCreateListing,
  validateAttributes,
  validateDetails,
} from './draft';

const CATEGORY: CategoryAttributesDto = {
  category: { id: 'fashion-shoes', name: 'Tenis' },
  path: [
    { id: 'fashion', name: 'Moda' },
    { id: 'fashion-shoes', name: 'Tenis' },
  ],
  items: [
    {
      id: 'brand',
      name: 'Marca',
      type: 'text',
      unit: null,
      required: true,
      isVariation: false,
      suggestedValues: [],
    },
    {
      id: 'weight',
      name: 'Peso',
      type: 'number',
      unit: 'kg',
      required: false,
      isVariation: false,
      suggestedValues: [],
    },
    {
      id: 'color',
      name: 'Color',
      type: 'text',
      unit: null,
      required: false,
      isVariation: true,
      suggestedValues: [],
    },
    {
      id: 'size',
      name: 'Talla',
      type: 'text',
      unit: null,
      required: false,
      isVariation: true,
      suggestedValues: [],
    },
  ],
};

const draft = (overrides: Partial<Draft>): Draft => ({
  ...EMPTY_DRAFT,
  category: CATEGORY,
  ...overrides,
});

describe('validateAttributes', () => {
  it(
    'needs required specs, numbers where numeric, and stock across combinations',
    {
      meta: {
        validates:
          'Al publicar, el formulario avisa si falta una característica obligatoria, un número, las combinaciones o su stock.',
      },
    },
    () => {
      expect(validateAttributes(draft({ specs: { weight: 'liviano' } }))).toEqual({
        brand: 'required',
        weight: 'number',
      });
      expect(validateAttributes(draft({ specs: { brand: 'Veloz' }, hasVariations: true }))).toEqual(
        {
          variations: 'noCombinations',
        },
      );
      expect(
        validateAttributes(
          draft({
            specs: { brand: 'Veloz' },
            hasVariations: true,
            dimensions: { color: ['Negro'] },
          }),
        ),
      ).toEqual({ variations: 'stock' });
    },
  );
});

describe('validateDetails', () => {
  it(
    'checks title length, prices and stock',
    {
      meta: {
        validates:
          'El formulario de publicar avisa si el título es muy corto, falta precio o stock, o el precio anterior es menor que el actual.',
      },
    },
    () => {
      expect(validateDetails(draft({ title: 'Corto', price: '0', stock: '0' }))).toEqual({
        title: 'title',
        price: 'price',
        stock: 'stock',
      });
      expect(
        validateDetails(
          draft({ title: 'Tenis Veloz para correr', price: '100.000', originalPrice: '90.000' }),
        ),
      ).toEqual({ originalPrice: 'original' });
    },
  );
});

describe('toCreateListing', () => {
  it(
    'builds the API request with variations and whole-peso prices',
    {
      meta: {
        validates:
          'Lo que el vendedor llenó en el formulario se envía completo y correcto, con precios en pesos enteros.',
      },
    },
    () => {
      const request = toCreateListing(
        draft({
          specs: { brand: ' Veloz ', weight: '' },
          hasVariations: true,
          dimensions: { color: ['Negro'], size: ['40', '41'] },
          variationStock: { 'color=Negro|size=40': '3', 'color=Negro|size=41': '' },
          title: ' Tenis Veloz para correr ',
          price: '180.000',
          originalPrice: '200.000',
          listingType: 'premium',
          pictures: [{ id: 'p1', url: '/api/files/listings/u/p1.webp', width: 1200, height: 900 }],
        }),
      );
      expect(request).toEqual({
        categoryId: 'fashion-shoes',
        title: 'Tenis Veloz para correr',
        description: '',
        condition: 'new',
        listingType: 'premium',
        price: { amount: '18000000', currency: 'COP' },
        originalPrice: { amount: '20000000', currency: 'COP' },
        attributes: [{ attributeId: 'brand', value: 'Veloz' }],
        variations: [
          {
            combination: [
              { attributeId: 'color', value: 'Negro' },
              { attributeId: 'size', value: '40' },
            ],
            availableQuantity: 3,
          },
          {
            combination: [
              { attributeId: 'color', value: 'Negro' },
              { attributeId: 'size', value: '41' },
            ],
            availableQuantity: 0,
          },
        ],
        pictures: ['/api/files/listings/u/p1.webp'],
      });
    },
  );
});
