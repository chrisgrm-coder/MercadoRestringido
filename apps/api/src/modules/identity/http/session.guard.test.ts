import { parseRoles } from './session.guard.js';

describe('parseRoles', () => {
  it('defaults to buyer', () => {
    expect(parseRoles(null)).toEqual(['buyer']);
  });

  it('parses comma-separated roles and drops unknown ones', () => {
    expect(parseRoles('buyer, seller,root')).toEqual(['buyer', 'seller']);
  });
});
