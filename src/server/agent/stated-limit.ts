export interface StatedLimit {
  rupees: number;
  /** "A dessert under 150" is about a dish. "Dinner under 350" is about the meal (ADR 8). */
  per: "dish" | "meal";
}

/**
 * The most the user said a dish or this meal may cost.
 *
 * The model is told to pass a limit on, but it can forget, so the app reads the user's words too.
 * When the words could mean something else, such as a price for each dish, this says nothing and
 * leaves it to the model.
 */
const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)(k)?(?![\p{L}\d])`;
const BEFORE = `(?:under|below|within|less than|(?:not|no) more than|at most|up ?to|max(?:imum)?|budget(?: is| of)?)`;
const AFTER = `(?:(?:ke|k|के) (?:andar|under|neeche|niche|अंदर|नीचे)|tak|तक|(?:se|से) (?:kam|कम))`;
const MONEY = String.raw`(?:\s*(?:rs\.?|rupees?|rupaye|rupay|रुपये|रुपए|/-))?`;

const LIMITS = [
  new RegExp(String.raw`(?<!\p{L})${BEFORE}\s+${AMOUNT}${MONEY}(?<rest>.{0,24})`, "giu"),
  new RegExp(
    String.raw`(?<![\p{L}\d])${AMOUNT}${MONEY}\s+${AFTER}(?![\p{L}\p{M}])(?<rest>.{0,24})`,
    "giu",
  ),
];

/** The number was about time, people or food, or about one dish of several. */
const NOT_THE_MEAL =
  /^\s*(min|hour|hr|sec|km|people|persons?|log|guests?|friends|cal|kcal|g(ram|m)?s?\b|%|stars?|each|every|per|a ?piece|a plate|(and|plus|with|aur) (an?|one|two|some|ek|do|\d))/iu;

/** A smaller number is a count or a rating. No dish costs this little. */
const SMALLEST = 20;

export function statedLimit(text: string): StatedLimit | null {
  const plain = text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const found = LIMITS.flatMap((pattern) => [...plain.matchAll(pattern)]);
  if (found.some((match) => NOT_THE_MEAL.test(match.groups?.rest ?? ""))) return null;
  const amounts = new Set(
    found.map(([, digits = "", k]) => Number(digits.replaceAll(",", "")) * (k ? 1000 : 1)),
  );
  const [amount] = amounts;
  if (amounts.size !== 1 || amount === undefined || amount < SMALLEST) return null;
  return { rupees: amount, per: "meal" };
}
