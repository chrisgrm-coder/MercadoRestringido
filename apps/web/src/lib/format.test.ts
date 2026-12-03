import { describe, expect, it } from 'vitest';
import { formatMoney, safeNext } from './format';

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/checkout?listing=1&qty=2')).toBe('/checkout?listing=1&qty=2');
  });

  it('refuses other origins and protocol-relative URLs', () => {
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext(undefined, '/account')).toBe('/account');
  });
});

describe('formatMoney', () => {
  it('formats Colombian pesos without zero cents', () => {
    expect(formatMoney({ amount: '129990000', currency: 'COP' })).toBe('$ 1.299.900');
  });
});
