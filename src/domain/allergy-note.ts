import { parseAllergens, wordsOf } from "./allergens";

const NAMES_ONE = /allerg|intoleran|anaphyla|epipen|(?<!\p{L})hives(?!\p{L})|एलर्जी/iu;
/** On its own this can be taste ("can't have it too spicy"), so it needs a food we know next to it. */
const CANNOT_HAVE =
  /(?<!\p{L})(can ?not|can['’]?t|must ?not|must ?n['’]?t) (eat|have|touch|tolerate|digest)(?!\p{L})/iu;
/** "No known allergies", "doesn't have any allergies", "allergies: none". */
const DENIAL =
  /(?<!\p{L})((no|non|without)[\s-]+(\p{L}+\s+)?|(not|(do|does|is|are|has|have)n['’]?t)\s+(\p{L}+\s+){0,2})(allerg|intoleran)\p{L}*|(allerg\p{L}*|एलर्जी):?\s+(none|nahin?|नहीं)(?!\p{L})/giu;

/** What a note about taste says about an allergy, without what it denies. Null when that is nothing. */
export function allergyInNote(note: string): string | null {
  const claimed = note.replace(DENIAL, " ");
  if (NAMES_ONE.test(claimed)) return claimed;
  const named = CANNOT_HAVE.test(claimed) && parseAllergens([claimed]).enforced.length > 0;
  return named ? claimed : null;
}

/**
 * Whether a profile already guards against it. A note is free text, so a food we do not know counts as
 * covered when the note mentions anything on the profile's own list of such foods.
 */
export function coversNote(
  profile: { allergens: readonly string[]; unverifiableAllergens: readonly string[] },
  claimed: string,
): boolean {
  const { enforced } = parseAllergens([claimed]);
  if (enforced.length > 0) return enforced.every((name) => profile.allergens.includes(name));
  const words = wordsOf(claimed);
  return profile.unverifiableAllergens
    .map(wordsOf)
    .some((name) => name.length > 0 && name.every((word) => words.includes(word)));
}
