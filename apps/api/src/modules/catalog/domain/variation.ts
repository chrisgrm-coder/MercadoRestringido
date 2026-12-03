/** One attribute value of a variation, e.g. { attributeId: 'size', value: '40' }. */
export interface CombinationPart {
  attributeId: string;
  value: string;
}

function normalise(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

/**
 * Stable key of a combination, independent of part order and of accents/case:
 * [{color: 'Azul Rey'}, {size: '40'}] -> "color=azul-rey|size=40".
 */
export function combinationKey(combination: readonly CombinationPart[]): string {
  const ids = combination.map((part) => part.attributeId);
  if (new Set(ids).size !== ids.length) {
    throw new RangeError(`An attribute repeats in the combination: ${ids.join(', ')}`);
  }
  return [...combination]
    .sort((a, b) => a.attributeId.localeCompare(b.attributeId))
    .map((part) => `${part.attributeId}=${normalise(part.value)}`)
    .join('|');
}

/** Shopper-facing label, in the given order: "Color: Negro · Talla: 40". */
export function variationLabel(
  combination: readonly CombinationPart[],
  attributeNames: ReadonlyMap<string, string>,
): string {
  return combination
    .map((part) => `${attributeNames.get(part.attributeId) ?? part.attributeId}: ${part.value}`)
    .join(' · ');
}
