import { parseRoles } from './roles.js';

describe('parseRoles', () => {
  it(
    'gives the buyer role when none is stored',
    { meta: { validates: 'Quien no tiene un rol asignado es comprador.' } },
    () => {
      expect(parseRoles(null)).toEqual(['buyer']);
    },
  );

  it(
    'parses comma-separated roles and drops unknown ones',
    {
      meta: {
        validates:
          'Una persona puede tener varios roles a la vez; los roles desconocidos se ignoran y no dan permisos.',
      },
    },
    () => {
      expect(parseRoles('buyer, seller,root')).toEqual(['buyer', 'seller']);
    },
  );
});
