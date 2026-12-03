import { combinationKey, variationLabel } from './variation.js';

describe('combinationKey', () => {
  it('ignores part order, case and accents', () => {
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
  });

  it('refuses a repeated attribute', () => {
    expect(() =>
      combinationKey([
        { attributeId: 'size', value: '40' },
        { attributeId: 'size', value: '41' },
      ]),
    ).toThrow(RangeError);
  });
});

describe('variationLabel', () => {
  it('names each attribute in order', () => {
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
  });
});
