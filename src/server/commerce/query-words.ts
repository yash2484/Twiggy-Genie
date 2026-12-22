/** Words people type around a dish name. "without" and "no" stay: dropping them flips the meaning. */
const FILLER = new Set(
  "a an and any dish food for from in item me meal of or order please some something the want with".split(
    " ",
  ),
);

/** The word itself plus what it could be the plural of. */
function forms(word: string): string[] {
  const found = [word];
  if (word.length > 3) {
    if (/[^s]s$/.test(word)) found.push(word.slice(0, -1));
    if (word.endsWith("es")) found.push(word.slice(0, -2));
    if (word.endsWith("ies")) found.push(`${word.slice(0, -3)}y`);
  }
  return found;
}

function tokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function queryWords(query: string): string[] {
  return tokens(query).filter((word) => !forms(word).some((form) => FILLER.has(form)));
}

/**
 * True when every word is in the dish's name, its cuisine or the kitchen's name. The kitchen's name
 * counts only if the query gives all of it: "Biryani Express" sells kathi rolls, so someone asking
 * for "chicken biryani" must not be shown those.
 */
export function matchesDish(
  words: string[],
  { dish, restaurant }: { dish: { name: string }; restaurant: { name: string; cuisine: string } },
): boolean {
  const unexplained = words.filter(
    (word) => !matchesWord(word, dish.name) && !matchesWord(word, restaurant.cuisine),
  );
  if (unexplained.length === 0) return true;
  const query = words.join(" ");
  const namesKitchen = tokens(restaurant.name)
    .filter((token) => !/^\d+$/.test(token))
    .every((token) => matchesWord(token, query));
  return namesKitchen && unexplained.every((word) => matchesWord(word, restaurant.name));
}

/** Whole words only, so "egg" does not match "veggie". */
export function matchesWord(word: string, text: string): boolean {
  const wanted = forms(word);
  return tokens(text).some((token) => forms(token).some((form) => wanted.includes(form)));
}
