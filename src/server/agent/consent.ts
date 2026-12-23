import { LIMIT_MARK, markLimits } from "./stated-limit";

/**
 * Reads a reply to a question Genie has open, such as "place this order for ₹272?".
 *
 * This is code and not a model call because it decides whether money is spent. It is deliberately
 * narrow. A reply counts as a yes only when the whole message is a yes. "Yes, make it two" and
 * "yes but no onions" are "other": they go to the model as a change, and the open quote is not used.
 */
export type Reply = "yes" | "no" | "other";

const YES = [
  "yes",
  "y",
  "yeah",
  "yep",
  "yup",
  "ya",
  "sure",
  "ok",
  "okay",
  "k",
  "confirm",
  "confirmed",
  "i confirm",
  "confirm it",
  "confirm that",
  "confirm order",
  "confirm the order",
  "confirm my order",
  "ok then",
  "okay then",
  "please do",
  "go ahead",
  "go for it",
  "do it",
  "do that",
  "just do it",
  "place it",
  "just place it",
  "place order",
  "place the order",
  "place my order",
  "order it",
  "order now",
  "order this",
  "book it",
  "sounds good",
  "looks good",
  "perfect",
  "absolutely",
  "definitely",
  "of course",
  "correct",
  "that is right",
  "lets do it",
  // Hinglish and Hindi
  "haan",
  "han",
  "haa",
  "ha",
  "haan ji",
  "ji haan",
  "ji",
  "theek hai",
  "thik hai",
  "theek",
  "thik",
  "kar do",
  "kar do na",
  "kardo",
  "kar de",
  "order kar do",
  "order kardo",
  "order karo",
  "bhej do",
  "mangwa do",
  "manga do",
  "chalega",
  "pakka",
  "bilkul",
  "sahi hai",
  "हाँ",
  "हां",
  "जी",
  "जी हाँ",
  "ठीक है",
  "कर दो",
  "ऑर्डर कर दो",
];

const NO = [
  "no",
  "n",
  "nope",
  "nah",
  "not now",
  "not yet",
  "no thanks",
  "no thank you",
  "stop",
  "wait",
  "hold on",
  "cancel",
  "cancel it",
  "cancel that",
  "dont",
  "do not",
  "dont order",
  "do not order",
  "dont place it",
  "leave it",
  "never mind",
  "nevermind",
  "forget it",
  // Hinglish and Hindi
  "nahi",
  "nahin",
  "na",
  "mat karo",
  "mat kar",
  "ruko",
  "ruk jao",
  "rehne do",
  "rahne do",
  "chhodo",
  "नहीं",
  "मत करो",
  "रुको",
  "रहने दो",
];

/**
 * Politeness, which never changes what is being agreed to. Words that lead somewhere, such as "and"
 * or "just", are not here: "yes and" is the start of a change, not a yes.
 */
const POLITE = [
  "please",
  "pls",
  "plz",
  "thanks",
  "thank you",
  "genie",
  "bro",
  "bhai",
  "yaar",
  "now",
  "abhi",
  // Only beside a yes or a no. On their own they are as often "no, that's fine".
  "fine",
  "thats fine",
  "that is fine",
  "thats ok",
  "thats okay",
  "that is ok",
  "that is okay",
];

/** Longest first, so "order kar do" is taken whole and not read as "kar do" with a stray word. */
const byLength = (phrases: string[]) =>
  phrases.map((phrase) => phrase.split(" ")).sort((a, b) => b.length - a.length);
const YES_PHRASES = byLength(YES);
const NO_PHRASES = byLength(NO);
const POLITE_PHRASES = byLength(POLITE);

/** What may sit around a yes without changing it. Any other symbol, such as 👎 or :(, might. */
const HARMLESS =
  /[:;]-?\)+|[\p{L}\p{M}\p{N}\s.,!'"’‘“”…\-–—₹।]|👍|👌|🙏|😊|🙂|😀|😃|😄|😁|😋|🤤|🎉|✅|✔|❤|\p{Emoji_Modifier}/gu;

/** "yes…", "yes….", "yes . . ." and "ok," trail off, as if more is coming. */
const UNFINISHED = /(\.\s*\.|[…,\-–—])[\s.!।]*$/u;

function tokenize(text: string): string[] {
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      // The last one is invisible: phones add it after a symbol to ask for the coloured version.
      .replace(/['’]|\uFE0F/g, "")
      .replace(/[^\p{L}\p{M}\p{N}₹?]+/gu, " ")
      .trim()
      .split(" ")
      .filter(Boolean)
  );
}

/** True when the tokens are nothing but these phrases and politeness, with at least one phrase. */
function madeOf(tokens: string[], phrases: string[][]): boolean {
  let matched = false;
  for (let i = 0; i < tokens.length; ) {
    const startsHere = (words: string[]) => words.every((word, k) => tokens[i + k] === word);
    const phrase = phrases.find(startsHere);
    const taken = phrase ?? POLITE_PHRASES.find(startsHere);
    if (!taken) return false;
    matched ||= phrase !== undefined;
    i += taken.length;
  }
  return matched;
}

const isPlain = (text: string) => !UNFINISHED.test(text) && text.replace(HARMLESS, "") === "";
/** "ha" is a Hinglish yes. "ha ha" is laughter. */
const isLaughter = (tokens: string[]) => /\bha ha\b/.test(tokens.join(" "));

/**
 * What a reply to a question about the ticket agrees to (ADR 8). Placing an order never uses this.
 *
 * - "yes": what was asked about, or `only` those of the dishes, by their place in the question.
 * - "yes_and_more": the same, and then something else.
 * - "unclear": it sounds agreeable, but could as well be "no, that is fine".
 */
export type Approval =
  { reply: "yes" | "yes_and_more"; only?: number[] } | { reply: "no" | "unclear" | "other" };

/** A dish the question named. */
export interface AskedDish {
  name: string;
  quantity: number;
}

/**
 * What a reply to a ticket question may be made of. A reply holding any other word is not agreement,
 * unless that word names a dish being asked for.
 */
type Part =
  | "soft"
  | "hedge"
  | "agree"
  | "lift"
  | "more"
  | "amount"
  | "only"
  | "add"
  | "ask"
  | "it"
  | "both"
  | "all"
  | "each"
  | "joiner"
  | "also"
  | "too"
  | "there"
  | "price"
  | "filler";

/** Verbs that follow a dish: "ek coke bhi daal do". There they ask for it and agree to nothing. */
const VERBS_AFTER_A_DISH = [
  "add kar do",
  "add kardo",
  "add karo",
  "add kar de",
  "add kar dena",
  "add kar dijiye",
  "add कर दो",
  "daal do",
  "daal do na",
  "daal de",
  "daal dena",
  "daal dijiye",
  "daaldo",
  "dal do",
  "डाल दो",
  "ऐड कर दो",
  "जोड़ दो",
];

const APPROVAL: Record<Part, string[]> = {
  // Agreeable, but could be "no, that is fine".
  soft: [
    "alright",
    "all right",
    "its alright",
    "its all right",
    "thats alright",
    "thats all right",
    "that is alright",
    "its fine",
    "it is fine",
    "its ok",
    "its okay",
    "it is ok",
    "it is okay",
    "fine",
    "thats fine",
    "that is fine",
    "thats ok",
    "thats okay",
    "that is ok",
    "that is okay",
    "cool",
    "great",
    "chalo",
    "i dont mind",
    "koi baat nahi",
    "कोई बात नहीं",
    "चलो",
  ],
  // Doubt, which only a plain instruction outweighs.
  hedge: ["hmm", "hm", "hmmm", "whatever"],
  agree: [
    ...YES,
    "sure why not",
    "works for me",
    "fine by me",
    ...["ok", "okay", "fine"].flatMap((so) => [`${so} with me`, `thats ${so} with me`]),
  ],
  // These agree to go over the limit, and to nothing else.
  lift: [
    "go over",
    "go over the limit",
    "go over budget",
    "over is fine",
    ...["i dont mind", "im ok with", "im okay with", "im fine with"].map(
      (so) => `${so} going over`,
    ),
    ...["its ok to", "its okay to", "its fine to", "you can"].flatMap((so) => [
      `${so} go over`,
      `${so} go over the limit`,
    ]),
    ...["limit", "budget"].flatMap((limit) => [
      ...["forget", "ignore", "never mind", "nevermind", "dont worry about"].flatMap((so) =>
        ["the ", "my "].map((the) => `${so} ${the}${limit}`),
      ),
      `forget ${limit}`,
      `ignore ${limit}`,
      ...["", "the ", "my "].map((the) => `${the}${limit} doesnt matter`),
      `remove the ${limit}`,
      `${limit} chhodo`,
      `${limit} chodo`,
    ]),
  ],
  more: ["something to drink", "something to eat"],
  // These agree to the dish and change how many.
  amount: [
    ...["two", "three", "four", "2", "3", "4"].flatMap((n) => [`make it ${n}`, `make that ${n}`]),
    "do kar do",
    "do kardo",
    "2 kar do",
    "दो कर दो",
    "ek aur",
  ],
  only: ["just", "only", "sirf", "सिर्फ"],
  add: [...VERBS_AFTER_A_DISH, "add", "lets add", "you can add"],
  // These need something after them.
  ask: [
    ...["order", "send", "give me", "get", "get me", "put", "include", "i want", "id like"],
    ...["ill have", "ill take", "i will have", "i will take"],
    ...[
      "go with",
      "go for",
      "go ahead with",
      "lets go with",
      "lets go for",
      "lets do",
      "lets have",
      "lets get",
    ],
  ],
  it: ["it", "that", "this", "isko", "ise", "ye", "yeh", "wo", "woh", "इसे", "ये"],
  both: [
    "both",
    "do both",
    "them both",
    "both of them",
    "both of these",
    "both of those",
    "both dishes",
    "both the dishes",
    "both items",
    "dono",
    "दोनों",
  ],
  all: [
    "them",
    "them all",
    "all",
    "all of them",
    "all of it",
    "everything",
    "these",
    "those",
    "sab",
    "saare",
    "सब",
    "सारे",
  ],
  each: ["one of each", "one each", "1 of each", "ek ek", "एक एक"],
  joiner: ["and", "plus", "aur", "और"],
  also: ["also"],
  too: ["too", "as well", "bhi", "भी"],
  there: ["cart", "ticket", "order"].flatMap((it) =>
    ["to", "on", "in"].flatMap((on) => [`${on} the ${it}`, `${on} my ${it}`]),
  ),
  price: [LIMIT_MARK],
  filler: [
    ...POLITE,
    "anyway",
    "any way",
    "still",
    "then",
    "phir",
    "fir",
    "phir bhi",
    "fir bhi",
    "for me",
    "chahiye",
  ],
};

/** Longest first, and among equals the earlier part wins, so "thats fine" is soft and not filler. */
const APPROVAL_PHRASES = Object.entries(APPROVAL)
  .flatMap(([part, phrases]) =>
    phrases.map((phrase) => ({ part: part as Part, words: phrase.split(" ") })),
  )
  .sort((a, b) => b.words.length - a.words.length);
const AFTER_DISH_PHRASES = byLength([
  ...VERBS_AFTER_A_DISH,
  "kar do",
  "kar do na",
  "kardo",
  "kar de",
  "manga do",
  "mangwa do",
  "bhej do",
  "chahiye",
  "कर दो",
]);

/** What may stand before the name of a dish. */
const DETERMINERS = new Set(
  "a an one some something another the ek kuch two three four 2 3 4 do teen एक कुछ दो तीन".split(
    " ",
  ),
);

/** Words that are never part of a dish asked for: they refuse, hedge, replace, ask or stall. */
const NOT_A_DISH = new Set(
  [
    "no not dont nope nah never nothing none nahi nahin nai na mat but instead only just without",
    "forget ignore avoid keep stay stick respect limits undo except remove cheaper less smaller anything else other different rather wait",
    "hold stop cancel leave skip drop delete replace swap change switch later maybe if or unless",
    "lekin magar par agar sirf sasta kam kum hata hatao badal badlo chhodo chodo rehne rahne ruko",
    "नहीं नही ना मत लेकिन मगर पर सिर्फ सस्ता कम हटा हटाओ बदल रुको",
    "cancelled canceled band bandh rok roko nikal nikaal nikalo बंद रोक निकाल",
    "option options choice choices menu list idea ideas suggestion suggestions alternative alternatives",
    "what which how why when where is are was were am be will would can could should shall does",
    "did tell show see check i me my you your we us he she they its kya kyun kaise kab kitna",
    "kahan batao dikhao क्या",
    "minute min second sec moment time thing question baat bit today tomorrow tonight kal baad",
    "total bill price cost rate discount money budget limit over high expensive costly pricey",
    "mehnga mehenga zyada jyada much many so to for from with in on at",
  ]
    .join(" ")
    .split(" "),
);

const startsAt = (tokens: string[], i: number) => (words: string[]) =>
  words.every((word, k) => tokens[i + k] === word);

const phraseAt = (tokens: string[], i: number) =>
  APPROVAL_PHRASES.find(({ words }) => startsAt(tokens, i)(words));

/**
 * Reads the words of a dish, such as "a coke too" or "ek lassi daal do". Returns null if there is none
 * here. `asked` is false when nothing says that the dish is wanted.
 */
function dishAt(tokens: string[], start: number, previous?: Part) {
  const determiner = DETERMINERS.has(tokens[start] ?? "") ? tokens[start] : undefined;
  const first = determiner ? start + 1 : start;
  const isDishWord = (i: number) => {
    const token = tokens[i] ?? "";
    return /\p{L}/u.test(token) && !NOT_A_DISH.has(token) && !phraseAt(tokens, i);
  };
  let end = first;
  while (end - first < 4 && isDishWord(end)) end++;
  if (end === first) return null;
  const words = tokens.slice(first, end);

  const trail = phraseAt(tokens, end);
  const too = trail?.part === "too" || trail?.part === "also";
  if (too) end += trail.words.length;
  const verb = AFTER_DISH_PHRASES.find(startsAt(tokens, end));
  end += verb?.length ?? 0;

  const verbBefore = previous === "add" || previous === "ask";
  const joined = previous === "joiner" || previous === "also";
  const wanted = verbBefore || joined || verb !== undefined || too;
  return { determiner, words, too, verb: verb !== undefined, wanted, end };
}

/** Which dish of the question these words name. Null if none, or if they fit more than one. */
function dishNamed(words: string[], asked: AskedDish[]): number | null {
  const fits = asked.flatMap(({ name }, i) => {
    const inName = new Set(tokenize(name));
    // "The paneer one"
    const said = words.at(-1) === "one" ? words.slice(0, -1) : words;
    return said.length > 0 && said.every((word) => inName.has(word)) ? [i] : [];
  });
  return fits.length === 1 ? (fits[0] ?? null) : null;
}

const NAMES_THEM: Part[] = ["both", "all", "each"];
const REFERS_BACK: Part[] = ["it", ...NAMES_THEM];

interface Reading {
  parts: Set<Part>;
  /** The dishes of the question that the reply names. */
  named: Set<number>;
  /** What else they want comes on top. "Yes, add a coke" could mean the coke instead. */
  onTop: boolean;
}

/** The parts of a reply, or null if some of it is not understood or it breaks off. */
function read(tokens: string[], asked: AskedDish[]): Reading | null {
  const parts = new Set<Part>();
  const named = new Set<number>();
  const inQuestion = new Set(asked.flatMap(({ name }) => tokenize(name)));
  let onTop = false;
  let newDish = false;
  let previous: Part | undefined;
  const more = (too: boolean) => {
    onTop ||= too || (!parts.has("more") && (parts.has("joiner") || parts.has("also")));
    parts.add("more");
    previous = "more";
  };
  for (let i = 0; i < tokens.length; ) {
    // "Ok so add it". At the end, "ok so" trails off.
    if (tokens[i] === "so" && i < tokens.length - 1) i++;
    const known = phraseAt(tokens, i);
    if (known) {
      i += known.words.length;
      if (known.part === "filler") continue;
      if (known.part === "there") {
        parts.add("there");
      } else if (known.part === "too") {
        if (previous === "more") onTop = true;
        parts.add("too");
      } else if (known.part === "price") {
        // "A drink under 100" is one more dish. "Both under 400" wants to stay within the limit, and
        // so may "the salad and the soup under 400".
        if (previous !== "more" || !newDish) return null;
      } else if (known.part === "more") {
        more(false);
      } else {
        // "Yes and also" still waits for something, as "yes and" does.
        const joined = previous === "joiner";
        if (known.part !== "also" || !joined) previous = known.part;
        parts.add(known.part);
        // "Yes, and that" wants it on top, like "that too". "Yes, and add that" does not.
        const verbAfter = AFTER_DISH_PHRASES.some(startsAt(tokens, i));
        if (known.part === "it" && joined && !verbAfter) parts.add("too");
      }
      continue;
    }
    const dish = dishAt(tokens, i, previous);
    if (!dish) return null;
    const index = dishNamed(dish.words, asked);
    if (index === null) {
      newDish = dish.determiner !== undefined && dish.determiner !== "the";
      // "That nice salad too" may well be the salad in the question.
      if (!dish.wanted || (!newDish && dish.words.some((word) => inQuestion.has(word))))
        return null;
      newDish ||= named.size === 0 && !REFERS_BACK.some((part) => parts.has(part));
      more(dish.too);
    } else {
      // "Another salad" and "two salads" want more of it than the question offered.
      const oneOrThe = dish.determiner === undefined || THE_ONE.has(dish.determiner);
      if (!oneOrThe || (dish.determiner !== "the" && asked[index]?.quantity !== 1)) return null;
      // "Yes, and the salad" may mean all of it, or only the salad.
      const says = dish.verb || parts.has("add") || parts.has("ask");
      if (
        !says &&
        !(asked.length === 1 && parts.has("agree")) &&
        named.size === 0 &&
        previous === "joiner"
      )
        return null;
      named.add(index);
      if (dish.verb) parts.add("add");
      previous = "it";
    }
    i = dish.end;
  }
  const brokeOff =
    previous === "joiner" || previous === "ask" || (previous === "only" && named.size === 0);
  return brokeOff ? null : { parts, named, onTop };
}
const THE_ONE = new Set(["the", "a", "an", "one", "ek", "एक"]);

/** "Shall I empty it and start again?" answered in its own words. Only there do they mean yes. */
const START_AGAIN =
  /(?<![\p{L}\p{M}])(?:(?:empty|clear|replace) (?:it|that|the (?:ticket|cart))|khali kar ?do|start (?:again|over|afresh|fresh|a new (?:one|ticket))|naya (?:ticket )?(?:shuru|start) (?:karo|kar ?do))(?![\p{L}\p{M}])/giu;

const ONLY_THUMBS_UP = /^\s*(?:(?:👍|👌|✅|✔)\p{Emoji_Modifier}?\uFE0F?\s*)+$/u;

/** Whether "both" or "one of each" means exactly the dishes in the question. */
const MEANS_THEM_ALL: [Part, (asked: AskedDish[]) => boolean][] = [
  ["both", (asked) => asked.length === 2 || (asked.length === 1 && asked[0]?.quantity === 2)],
  ["all", (asked) => asked.length >= 2 || asked.some(({ quantity }) => quantity > 1)],
  ["each", (asked) => asked.length >= 2 && asked.every(({ quantity }) => quantity === 1)],
];

function approvalOf({ parts, named, onTop }: Reading, asked: AskedDish[]): Approval {
  const hasAny = (any: Part[]) => any.some((part) => parts.has(part));
  const verb = hasAny(["add", "ask"]);
  // "Add it" agrees to what was asked. "Add a coke" does not.
  const agrees = hasAny(["agree", "lift"]);
  const agreed = agrees || (verb && (hasAny(REFERS_BACK) || named.size > 0));
  const other = { reply: "other" } as const;

  if (parts.has("only")) {
    const saysWhat = named.size > 0 || (verb && hasAny(REFERS_BACK));
    if (!saysWhat || hasAny(["more", "amount"])) return other;
  }
  if (hasAny(NAMES_THEM)) {
    if (named.size > 0 && named.size < asked.length) return other;
    const exact = MEANS_THEM_ALL.every(([part, fits]) => !parts.has(part) || fits(asked));
    // After a question about one dish, "both" also means one from earlier in the chat.
    if (!exact) return agreed && asked.length === 1 ? { reply: "yes_and_more" } : other;
  }
  const only = named.size > 0 ? { only: [...named].sort((a, b) => a - b) } : {};
  if (parts.has("more")) return agreed && onTop ? { reply: "yes_and_more", ...only } : other;
  if (parts.has("amount")) return agreed ? { reply: "yes_and_more", ...only } : other;
  if (named.size > 0) return agreed ? { reply: "yes", ...only } : other;
  if (verb) return { reply: "yes" };
  // The question named the dishes, so "both please" answers it. "That" alone could mean anything.
  const settled = agrees || hasAny(NAMES_THEM);
  if (settled && !parts.has("hedge")) return { reply: "yes" };
  return hasAny(["soft", "hedge"]) ? { reply: "unclear" } : other;
}

/** On its own, a yes to ordering the ticket as it is. The question was whether to change it. */
const PLACES_THE_ORDER =
  /(?<![\p{L}\p{M}])(?:(?:place|confirm) (?:the |my |an? )?order|(?:place|book) it|order (?:now|kar ?do|karo)|ऑर्डर कर दो)(?![\p{L}\p{M}])/iu;

/** What any reply about the ticket comes down to, or the parts it is made of. */
function readParts(text: string, asked: AskedDish[]): Reply | Reading {
  const besides = text.replace(PLACES_THE_ORDER, " ");
  if (besides !== text && readReply(tokenize(besides).join(" ")) !== "yes") return "other";
  const reply = readReply(text);
  if (reply !== "other") return reply;
  if (ONLY_THUMBS_UP.test(text)) return "yes";
  const tokens = tokenize(text);
  // A question, a trailing "…" or a 👎 is not agreement, whatever words come with it.
  if (!isPlain(text) || isLaughter(tokens)) return "other";
  return read(tokens, asked) ?? "other";
}

/** Reads the answer to "add them anyway?" about these dishes. */
export function readApproval(text: string, asked: AskedDish[]): Approval {
  const reading = readParts(markLimits(text), asked);
  return typeof reading === "string" ? { reply: reading } : approvalOf(reading, asked);
}

/**
 * Reads the answer to "shall I empty it and start again?". A wrong yes throws dishes away, and
 * "add it too" wants both, so only a plain yes or the question's own words will do.
 */
export function readStartAgain(text: string): Reply | "unclear" {
  const reading = readParts(text.replace(START_AGAIN, "yes"), []);
  if (typeof reading === "string") return reading;
  const { parts } = reading;
  const plain: Part[] = ["agree", "joiner", "add", "ask", "it"];
  const toThePoint = [...parts].every((part) => plain.includes(part));
  if (parts.has("agree") && toThePoint) return "yes";
  return parts.has("more") || parts.has("amount") || parts.has("only") ? "other" : "unclear";
}

export function readReply(text: string): Reply {
  const tokens = tokenize(text);
  // A question is never consent: "ok?" asks for something, it does not agree to it.
  if (tokens.some((token) => token.includes("?"))) return "other";
  if (isLaughter(tokens)) return "other";
  if (madeOf(tokens, YES_PHRASES)) return isPlain(text) ? "yes" : "other";
  if (madeOf(tokens, NO_PHRASES)) return "no";
  return "other";
}
