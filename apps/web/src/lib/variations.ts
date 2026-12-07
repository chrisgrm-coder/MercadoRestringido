import type { VariationDto } from '@mr/contracts';

/** The value picked for each variation attribute: { color: 'Negro', size: '40' }. */
export type Selection = Record<string, string>;

function valueOf(variation: VariationDto, attributeId: string): string | undefined {
  return variation.combination.find((part) => part.attributeId === attributeId)?.value;
}

function matches(variation: VariationDto, selection: Selection): boolean {
  return Object.entries(selection).every(([id, value]) => valueOf(variation, id) === value);
}

function selectionOf(variation: VariationDto): Selection {
  return Object.fromEntries(variation.combination.map((part) => [part.attributeId, part.value]));
}

/** Starts on the first variation in stock (or the first one), like large marketplaces do. */
export function initialSelection(variations: VariationDto[]): Selection {
  const first = variations.find((v) => v.availableQuantity > 0) ?? variations[0];
  return first ? selectionOf(first) : {};
}

/** The variation the selection points to, if every attribute is chosen. */
export function selectedVariation(
  variations: VariationDto[],
  selection: Selection,
): VariationDto | undefined {
  return variations.find(
    (v) => v.combination.length === Object.keys(selection).length && matches(v, selection),
  );
}

/** Whether picking `value` keeps the other choices and leaves something to buy. */
export function isAvailable(
  variations: VariationDto[],
  selection: Selection,
  attributeId: string,
  value: string,
): boolean {
  const wanted = { ...selection, [attributeId]: value };
  return variations.some((v) => v.availableQuantity > 0 && matches(v, wanted));
}

/** Whether any variation in stock has this value at all (otherwise it is shown as sold out). */
export function existsInStock(variations: VariationDto[], attributeId: string, value: string) {
  return variations.some((v) => v.availableQuantity > 0 && valueOf(v, attributeId) === value);
}

/**
 * Picks a value. If that breaks the combination (e.g. black has no size 41), the other
 * attributes jump to the first variation in stock with the new value.
 */
export function choose(
  variations: VariationDto[],
  selection: Selection,
  attributeId: string,
  value: string,
): Selection {
  const wanted = { ...selection, [attributeId]: value };
  if (variations.some((v) => v.availableQuantity > 0 && matches(v, wanted))) return wanted;
  const fallback =
    variations.find((v) => v.availableQuantity > 0 && valueOf(v, attributeId) === value) ??
    variations.find((v) => valueOf(v, attributeId) === value);
  return fallback ? selectionOf(fallback) : wanted;
}
