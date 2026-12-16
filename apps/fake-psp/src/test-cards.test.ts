import { outcomeFor } from './test-cards.js';

describe('outcomeFor', () => {
  it(
    'approves a payment when the cardholder is APRO',
    { meta: { validates: 'Las tarjetas de prueba a nombre de APRO se aprueban.' } },
    () => {
      expect(outcomeFor('apro')).toEqual({ status: 'approved', statusDetail: 'accredited' });
    },
  );

  it(
    'leaves a payment pending when the cardholder is CONT',
    { meta: { validates: 'Las tarjetas de prueba a nombre de CONT dejan el pago en revisión.' } },
    () => {
      expect(outcomeFor('CONT').status).toBe('pending');
    },
  );

  it(
    'rejects a payment for any cardholder that is not a test name',
    { meta: { validates: 'Una tarjeta con un nombre que no es de prueba siempre se rechaza.' } },
    () => {
      expect(outcomeFor('John Doe').status).toBe('rejected');
    },
  );
});
