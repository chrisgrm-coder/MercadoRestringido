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
  it('formats minor units with the currency', () => {
    expect(formatMoney({ amount: '38999900', currency: 'ARS' })).toContain('389,999.00');
  });
});
