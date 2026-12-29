/**
 * Questions, answers and listings are public and must keep the sale inside the platform, so
 * contact details are not allowed (as on large marketplaces). Plain regexes: cheap, predictable
 * and easy to explain to the user; a determined user can still get around them.
 */
export type ContactKind = 'email' | 'phone' | 'url' | 'social';

const RULES: [ContactKind, RegExp][] = [
  ['email', /[^\s@]+@[^\s@]+\.[^\s@]+|\barroba\b/i],
  // Colombian mobiles and landlines: "300 123 4567", "+57 3001234567", "601-234-5678",
  // "234 5678". Dots are left alone: "$ 1.299.900" is a price, not a phone.
  ['phone', /(?:\+\d{1,3}[\s-]?)?\b\d{3}[\s-]?\d{3}[\s-]?\d{4}\b|\b\d{3}[\s-]\d{4}\b|\b\d{7,}\b/],
  ['url', /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|co|net|org|io|me|ly|shop|store)\b/i],
  ['social', /\b(?:whats?app|wpp|wsp|telegram|instagram|insta|facebook|tiktok)\b/i],
];

/** The first kind of contact detail found in the text, or null when it is clean. */
export function findContactInfo(text: string): ContactKind | null {
  for (const [kind, pattern] of RULES) if (pattern.test(text)) return kind;
  return null;
}

/** What replaces a contact detail in a masked text. */
export const MASK = '***';

/**
 * Hides every contact detail instead of refusing the text: private messages between a buyer and
 * a seller may need them less than public questions, but the sale still stays on the platform.
 */
export function maskContactInfo(text: string): { text: string; masked: boolean } {
  let masked = false;
  let result = text;
  for (const [, pattern] of RULES) {
    result = result.replace(new RegExp(pattern.source, `${pattern.flags}g`), () => {
      masked = true;
      return MASK;
    });
  }
  return { text: result, masked };
}
