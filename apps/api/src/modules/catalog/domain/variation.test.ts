import { combinationKey, variationLabel } from './variation.js';

describe('combinationKey', () => {
  it(
    'ignores part order, case and accents',
    {
      meta: {
        validates:
          'La misma combinación de color y talla se reconoce como una sola, sin importar el orden, las mayúsculas o las tildes.',
      },
    },
    () => {
      const a = combinationKey([
        { attributeId: 'size', value: '40' },
        { attributeId: 'color', value: 'Azul Rey' },
      ]);
      const b = combinationKey([
        { attributeId: 'color', value: 'azul rey' },
        { attributeId: 'size', value: '40' },
      ]);
      expect(a).toBe('color=azul-rey|size=40');
      expect(b).toBe(a);
      expect(combinationKey([{ attributeId: 'color', value: 'Café' }])).toBe('color=cafe');
    },
  );

  it(
    'refuses a repeated attribute',
    {
      meta: {
        validates:
          'Una variante no puede tener dos valores para la misma opción, como dos tallas a la vez.',
      },
    },
    () => {
      expect(() =>
        combinationKey([
          { attributeId: 'size', value: '40' },
          { attributeId: 'size', value: '41' },
        ]),
      ).toThrow(RangeError);
    },
  );
});

describe('variationLabel', () => {
  it(
    'joins attribute names and values into one label, in order',
    {
      meta: {
        validates:
          'La variante elegida se muestra con un texto claro, como "Color: Negro · Talla: 40".',
      },
    },
    () => {
      const names = new Map([
        ['color', 'Color'],
        ['size', 'Talla'],
      ]);
      expect(
        variationLabel(
          [
            { attributeId: 'color', value: 'Negro' },
            { attributeId: 'size', value: '40' },
          ],
          names,
        ),
      ).toBe('Color: Negro · Talla: 40');
    },
  );
});
