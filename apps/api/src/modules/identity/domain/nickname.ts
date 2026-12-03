/** Public nickname rules: uppercase letters, digits and underscores, 3 to 20 characters. */
export const NICKNAME_PATTERN = /^[A-Z0-9_]{3,20}$/;

const BASE_MAX_LENGTH = 14;

/**
 * Derives the nickname stem from the user's name (or the email's local part as a fallback):
 * accents stripped, uppercase, only A-Z and 0-9. "José Pérez" -> "JOSEPEREZ".
 */
export function nicknameBase(name: string, email: string): string {
  const clean = (value: string) =>
    value
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const fromName = clean(name);
  const base = fromName.length >= 3 ? fromName : clean(email.split('@')[0] ?? '');
  return (base.length >= 3 ? base : 'USER').slice(0, BASE_MAX_LENGTH);
}

/** A candidate nickname: the stem plus a numeric suffix, e.g. "JOSEPEREZ482". */
export function nicknameCandidate(base: string, suffix: number): string {
  const nickname = `${base}${suffix}`;
  if (!NICKNAME_PATTERN.test(nickname)) throw new RangeError(`Invalid nickname "${nickname}"`);
  return nickname;
}
