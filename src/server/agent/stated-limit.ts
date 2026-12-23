export interface StatedLimit {
  rupees: number;
  /** "A dessert under 150" is about a dish. "Dinner under 350" is about the meal (ADR 8). */
  per: "dish" | "meal";
}

/**
 * The most the user said a dish or this meal may cost.
 *
 * The model is told to pass a limit on, but it can forget, so the app reads the user's words too.
 * When the words could mean something else, such as a price for each person, this says nothing and
 * leaves it to the model.
 */
const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)(k)?(?![\p{L}\d])`;
const BEFORE = `(?:under|below|within|less than|(?:not|no) more than|at most|up ?to|max(?:imum)?|budget(?: is| of)?)`;
const AFTER = `(?:(?:ke|k|के) (?:andar|under|neeche|niche|अंदर|नीचे)|tak|तक|(?:se|से) (?:kam|कम))`;
const MONEY = String.raw`(?:\s*(?:rs\.?|rupees?|rupaye|rupay|रुपये|रुपए|/-))?`;
/** Right after an amount, these make it a price for one dish. */
const A_DISH = "(?:each|apiece|a ?piece|a plate|per (?:dish|item|plate|piece))";

const LIMITS = [
  new RegExp(String.raw`(?<!\p{L})${BEFORE}\s+${AMOUNT}${MONEY}(?<rest>.{0,24})`, "giu"),
  new RegExp(
    String.raw`(?<![\p{L}\d])${AMOUNT}${MONEY}\s+${AFTER}(?![\p{L}\p{M}])(?<rest>.{0,24})`,
    "giu",
  ),
];
/** "150 per dish" and "200 a plate" state a limit with no "under" or "tak". */
const PRICE_A_DISH = new RegExp(
  String.raw`(?<![\p{L}\d])${AMOUNT}${MONEY}\s+(?<rest>${A_DISH}(?![\p{L}\p{M}]).{0,24})`,
  "giu",
);

/** The number was about time, people or food, or about one dish of several. */
const NOT_A_PRICE =
  /^\s*(min|hour|hr|sec|km|people|persons?|log|guests?|friends|cal|kcal|g(ram|m)?s?\b|%|stars?|per\s+(?!(dish|item|plate|piece|order|meal)\b)|(and|plus|with|aur) (an?|one|two|some|ek|do|\d))/iu;

/** Whole words only, in either script: "कुल" is a total and "कुल्फी" is a dessert. */
const words = (...patterns: string[]) =>
  new RegExp(String.raw`(?<![\p{L}\p{M}])(?:${patterns.join("|")})(?![\p{L}\p{M}])`, "iu");

const COUNT = String.raw`(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)`;
const PEOPLE = [
  String.raw`for ${COUNT}(?![\d,]| ?(?:rs|rupees?|min|₹|k\b))`,
  `(?:${COUNT}|do|teen|chaa?r|paanch) (?:people|persons|pax|log|logo|logon|friends|of us)`,
  "(?:both|all) of us",
  "for one person",
];
const SOME_PEOPLE = words(...PEOPLE);

const PER_PERSON = words(
  "(?:per|each|every|a) (?:person|head|pax)",
  "(?:each|one) of us",
  "per (?:banda|insaan|aadmi)",
  "har (?:ek )?(?:bande|banda|aadmi|insaan|person)",
  "प्रति व्यक्ति",
  "हर (?:एक )?(?:व्यक्ति|आदमी|इंसान|बंदे|बंदा)",
);

/** "add one of each under 500" is about the dishes added, not about what each may cost. */
const EACH_BEFORE = words(`(?<!of )each ${BEFORE}`);
const EACH_AFTER = /^\s*(each|apiece)(?![\p{L}\p{M}])(?!\s*(dish|item|plate))/iu;
const DISH_AFTER = new RegExp(String.raw`^\s*${A_DISH}(?![\p{L}\p{M}])`, "iu");
const DISH_NAMED = words(
  "(?:each|every|per) (?:dish|item|plate)",
  "har (?:ek )?(?:dish|item)",
  "हर (?:एक )?डिश",
);

const WHOLE_BILL = words(
  "total",
  "in all",
  "all together",
  "altogether",
  "overall",
  "budget(?![ -]friendly)",
  "spend(?:ing)?",
  "bill",
  "(?:for|keep) everything",
  "(?:the|my|whole|entire) order",
  "per order",
  `keep (?:it|this) ${BEFORE}`,
  "breakfast",
  "brunch",
  "lunch",
  "dinner",
  "supper",
  "meal",
  ...PEOPLE,
  "kul",
  "sab mila ?(?:ke|kar)",
  "kharch[ae]?",
  "na+sht[ae]",
  "(?:dopahar|raat) k[ae] khan[ae]",
  "टोटल",
  "कुल",
  "बजट",
  "बिल",
  "सब मिला ?(?:के|कर)",
  "खर्च[ाे]?",
  "नाश्त[ाे]",
  "(?:दोपहर|रात) (?:का|के) (?:खाना|खाने)",
);

/** A smaller number is a count or a rating. No dish costs this little. */
const SMALLEST = 20;

const rupeesIn = ([, digits = "", k]: RegExpExecArray) =>
  Number(digits.replaceAll(",", "")) * (k ? 1000 : 1);

export function statedLimit(text: string): StatedLimit | null {
  const plain = text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const found = [
    ...LIMITS.flatMap((pattern) => [...plain.matchAll(pattern)]),
    // "add 1 each" is a count, so it must not count as a second amount.
    ...[...plain.matchAll(PRICE_A_DISH)].filter((match) => rupeesIn(match) >= SMALLEST),
  ];
  const after = found.map((match) => match.groups?.rest ?? "");
  if (PER_PERSON.test(plain) || after.some((rest) => NOT_A_PRICE.test(rest))) return null;
  const amounts = new Set(found.map(rupeesIn));
  const [amount] = amounts;
  if (amounts.size !== 1 || amount === undefined || amount < SMALLEST) return null;

  const each = EACH_BEFORE.test(plain) || after.some((rest) => EACH_AFTER.test(rest));
  // "200 each for 4 people" is a price for each person.
  if (each && SOME_PEOPLE.test(plain)) return null;
  const aDish = each || DISH_NAMED.test(plain) || after.some((rest) => DISH_AFTER.test(rest));
  return { rupees: amount, per: aDish || !WHOLE_BILL.test(plain) ? "dish" : "meal" };
}
