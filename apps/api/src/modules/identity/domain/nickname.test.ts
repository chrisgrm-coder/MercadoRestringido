import { NICKNAME_PATTERN, nicknameBase, nicknameCandidate } from './nickname.js';

describe('nickname', () => {
  it(
    'strips accents and symbols and uppercases the name',
    {
      meta: {
        validates:
          'El apodo inicial sale del nombre de la persona, en mayúsculas y sin tildes ni símbolos.',
      },
    },
    () => {
      expect(nicknameBase('José Pérez-Núñez', 'x@example.com')).toBe('JOSEPEREZNUNEZ');
    },
  );

  it(
    'falls back to the email local part when the name is too short',
    {
      meta: {
        validates: 'Si el nombre es muy corto, el apodo se arma con la primera parte del e-mail.',
      },
    },
    () => {
      expect(nicknameBase('Al', 'maria.gomez@example.com')).toBe('MARIAGOMEZ');
    },
  );

  it(
    'falls back to USER when nothing usable remains',
    {
      meta: {
        validates: 'Si ni el nombre ni el e-mail sirven para el apodo, se usa USER como base.',
      },
    },
    () => {
      expect(nicknameBase('??', '!!@example.com')).toBe('USER');
    },
  );

  it(
    'caps the stem so the suffix always fits',
    {
      meta: {
        validates:
          'Los nombres largos se recortan para que el apodo, con su número final, siga siendo válido.',
      },
    },
    () => {
      const base = nicknameBase('Maximiliano Bartolomeo Fernandez', 'x@example.com');
      expect(base).toHaveLength(14);
      expect(nicknameCandidate(base, 99999)).toMatch(NICKNAME_PATTERN);
    },
  );
});
