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

/** Whole words only, so "egg" does not match "veggie". */
export function matchesWord(word: string, text: string): boolean {
  const wanted = forms(word);
  return tokens(text).some((token) => forms(token).some((form) => wanted.includes(form)));
}
