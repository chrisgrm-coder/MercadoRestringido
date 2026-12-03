import { NICKNAME_PATTERN, nicknameBase, nicknameCandidate } from './nickname.js';

describe('nickname', () => {
  it('strips accents and symbols and uppercases the name', () => {
    expect(nicknameBase('José Pérez-Núñez', 'x@example.com')).toBe('JOSEPEREZNUNEZ');
  });

  it('falls back to the email local part when the name is too short', () => {
    expect(nicknameBase('Al', 'maria.gomez@example.com')).toBe('MARIAGOMEZ');
  });

  it('falls back to USER when nothing usable remains', () => {
    expect(nicknameBase('??', '!!@example.com')).toBe('USER');
  });

  it('caps the stem so the suffix always fits', () => {
    const base = nicknameBase('Maximiliano Bartolomeo Fernandez', 'x@example.com');
    expect(base).toHaveLength(14);
    expect(nicknameCandidate(base, 99999)).toMatch(NICKNAME_PATTERN);
  });
});
