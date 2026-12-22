const anyOf = new Intl.ListFormat("en", { type: "disjunction" });

/**
 * For allergies the catalogue has no label for. We cannot enforce them, so every surface that
 * shows food has to say that instead of staying quiet.
 */
export function allergenWarnings(unverifiable: readonly string[]): string[] {
  const words = [...new Set(unverifiable)].sort();
  if (words.length === 0) return [];
  return [
    `The catalogue has no label for ${anyOf.format(words)}, so dishes are not checked for that. Ask the restaurant before ordering.`,
  ];
}
