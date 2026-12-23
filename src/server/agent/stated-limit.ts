export interface StatedLimit {
  rupees: number;
  /**
   * "A dessert under 150" is about a dish. "Dinner under 350" is about the meal (ADR 8). "Make it 500"
   * changes a limit they gave before, so it is about the same thing as that one.
   */
  per: "dish" | "meal" | "same";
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
  /^\s*(min|hour|hr|sec|km|people|persons?|log|guests?|friends|cal|kcal|ml\b|lit(re|er)|g(ram|m)?s?\b|%|stars?|per\s+(?!(dish|item|plate|piece|order|meal)\b)|(and|plus|with|aur) ((an?|one|two|some|ek|do)\b|\d))/iu;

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

const THE_LIMIT = "(?:(?:the|my|our) )?(?:limit|budget|लिमिट|बजट)";
const DONE = "(?: (?:now|instead(?: of (?:₹|rs )?\\d+)?|hai|kardo|kar do|kar de|कर दो|है))*";
const replacing = (per: "same" | "meal", ...patterns: string[]) =>
  patterns.map((pattern) => ({
    per,
    words: new RegExp(
      String.raw`(?<![\p{L}\p{M}\d])${pattern.replaceAll(" ", String.raw`\s+`)}${DONE.replaceAll(" ", String.raw`\s+`)}(?![\p{L}\p{M}\d])`,
      "iu",
    ),
  }));
const CHANGES = [
  ...replacing(
    "same",
    `(?:increase|raise|change|set|update|bump|move|extend|stretch) (?:${THE_LIMIT}|it|that) (?:up )?(?:to|at) ${AMOUNT}${MONEY}`,
    `make (?:${THE_LIMIT}|it|that) (?:to )?${AMOUNT}${MONEY}`,
  ),
  // A limit of theirs, and not a change to the one in the question. It covers all they will pay.
  ...replacing(
    "meal",
    `${THE_LIMIT} (?:(?:is|to|at|of|ko|now) ){0,2}${AMOUNT}${MONEY}`,
    `i can (?:go|spend|do|stretch) (?:up ?to |to )?${AMOUNT}${MONEY}`,
  ),
  ...replacing(
    "same",
    `(?:up ?to )?${AMOUNT}${MONEY} is (?:ok(?:ay)?|fine|good|alright|all right)`,
    `${AMOUNT}${MONEY} (?:kardo|kar do|कर दो)`,
    `${AMOUNT}${MONEY} (?:tak|तक) (?:chalega|chal jayega|the+k hai|thik hai|ok(?:ay)?|kardo|kar do|चलेगा|ठीक है|कर दो)`,
    `i mean(?:t)? (?:${BEFORE} )?${AMOUNT}${MONEY}(?: ${A_DISH})?`,
  ),
];
/** "Make it 12" is a count. Only words such as "limit" make a small number a price. */
const SMALLEST_WITHOUT_WORDS = 100;

/** "Don't make it 600" */
const REFUSED = /(?<!\p{L})(?:don['’]?t|not|never|mat)\s+$/iu;
/** Any other word makes it something else, such as "change it to 500 MG Road". */
const ENDS_THE_AMOUNT =
  /^\s*(?:$|[^\p{L}\p{M}\d\s]|(?:and|plus|aur|then|so|but|please|pls|total|in all|each|per|for|or|with|max|maximum|only|if|और)(?![\p{L}\p{M}]))/iu;

const inWesternDigits = (text: string) =>
  text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));

/** A limit put in place of an earlier one, such as "make it 500", and what else the message says. */
export function raisedLimit(text: string): (StatedLimit & { rest: string }) | null {
  const plain = inWesternDigits(text);
  if (PER_PERSON.test(plain)) return null;
  for (const { per: unlessSaid, words: change } of CHANGES) {
    const match = change.exec(plain);
    if (!match) continue;
    const [words] = match;
    const rupees = rupeesIn(match);
    const after = plain.slice(match.index + words.length);
    if (REFUSED.test(plain.slice(0, match.index)) || NOT_A_PRICE.test(after)) return null;
    const named = /limit|budget|लिमिट|बजट/iu.test(words);
    if (rupees < (named ? SMALLEST : SMALLEST_WITHOUT_WORDS)) return null;
    if (!named && !ENDS_THE_AMOUNT.test(after)) return null;
    const aDish = new RegExp(`${A_DISH}$`, "iu").test(words) || DISH_AFTER.test(after);
    // "200 each for 4 people" is a price for each person.
    if (aDish && SOME_PEOPLE.test(plain)) return null;
    const per = aDish ? "dish" : WHOLE_BILL.test(plain) ? "meal" : unlessSaid;
    return { rupees, per, rest: `${plain.slice(0, match.index)} ${after}` };
  }
  return null;
}

/** Stands for "under 100", for code that cares where a limit is said and not how much it is. */
export const LIMIT_MARK = "limitmark";

export function markLimits(text: string): string {
  return LIMITS.reduce(
    (left, pattern) => left.replace(pattern, (...match) => ` ${LIMIT_MARK} ${match.at(-1).rest}`),
    inWesternDigits(text),
  );
}

/** Whether the words are about a limit at all, even one that code cannot read. */
export const mentionsLimit = (text: string): boolean => MENTIONS_A_LIMIT.test(text);
const MENTIONS_A_LIMIT = words(
  "limit",
  "budget(?![ -]friendly)",
  "(?:rupees|rs|hundred|thousand) (?:more|extra|zyada)",
  "लिमिट",
  "बजट",
);

export function statedLimit(text: string): StatedLimit | null {
  const raised = raisedLimit(text);
  if (raised) return { rupees: raised.rupees, per: raised.per };
  const plain = inWesternDigits(text);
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
