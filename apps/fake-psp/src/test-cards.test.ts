import { outcomeFor } from './test-cards.js';

describe('outcomeFor', () => {
  it('approves APRO', () => {
    expect(outcomeFor('apro')).toEqual({ status: 'approved', statusDetail: 'accredited' });
  });

  it('leaves CONT pending', () => {
    expect(outcomeFor('CONT').status).toBe('pending');
  });

  it('rejects unknown holders', () => {
    expect(outcomeFor('John Doe').status).toBe('rejected');
  });
});
