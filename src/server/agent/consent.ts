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
 * - "yes": exactly what was asked about.
 * - "yes_and_more": going past the limit, together with a wider or different request.
 * - "unclear": it sounds agreeable, but could as well be "no, that is fine".
 */
export type Approval = Reply | "yes_and_more" | "unclear";

/**
 * What a reply to a ticket question may be made of. A reply holding any other word is not agreement,
 * unless that word names a dish being asked for.
 */
type Part =
  | "soft"
  | "hedge"
  | "agree"
  | "more"
  | "add"
  | "ask"
  | "it"
  | "both"
  | "all"
  | "each"
  | "joiner"
  | "also"
  | "too"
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
    "go over",
    "go over the limit",
    "go over budget",
    "over is fine",
    ...["i dont mind", "im ok with", "im okay with", "im fine with"].map(
      (so) => `${so} going over`,
    ),
  ],
  more: [
    ...["two", "three", "four", "2", "3", "4"].flatMap((n) => [`make it ${n}`, `make that ${n}`]),
    "something to drink",
    "something to eat",
    "do kar do",
    "do kardo",
    "2 kar do",
    "दो कर दो",
    "ek aur",
  ],
  add: [...VERBS_AFTER_A_DISH, "add"],
  // These need something after them.
  ask: ["order", "send", "give me", "get me", "i want", "ill have"],
  it: ["it", "that", "this", "isko", "ise", "ye", "yeh", "wo", "woh", "इसे", "ये"],
  both: [
    "both",
    "do both",
    "them both",
    "both of them",
    "both of these",
    "both of those",
    "dono",
    "दोनों",
  ],
  all: ["them", "them all", "all", "all of them", "these", "those", "sab", "saare", "सब", "सारे"],
  each: ["one of each", "one each", "1 of each", "ek ek", "एक एक"],
  joiner: ["and", "and also", "plus", "aur", "aur bhi", "और"],
  also: ["also"],
  too: ["too", "as well", "bhi", "भी"],
  filler: [
    ...POLITE,
    "anyway",
    "any way",
    "still",
    "then",
    "phir bhi",
    "fir bhi",
    "for me",
    "to the cart",
    "to my cart",
    "to the ticket",
    "to my ticket",
    "to the order",
    "to my order",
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
    "except remove cheaper less smaller anything else other different rather wait",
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
 * Reads a request for a dish the question did not name, such as "a coke too" or "ek lassi daal do".
 * Returns where it ends, or null if these words are not clearly one.
 */
function dishRequestEnd(tokens: string[], start: number, previous?: Part): number | null {
  const counted = DETERMINERS.has(tokens[start] ?? "");
  const first = counted ? start + 1 : start;
  const isDishWord = (i: number) => {
    const token = tokens[i] ?? "";
    return /\p{L}/u.test(token) && !NOT_A_DISH.has(token) && !phraseAt(tokens, i);
  };
  let end = first;
  while (end - first < 4 && isDishWord(end)) end++;
  if (end === first) return null;

  const trail = phraseAt(tokens, end);
  const trailing = trail?.part === "too" || trail?.part === "also";
  if (trailing) end += trail.words.length;
  const verb = AFTER_DISH_PHRASES.find(startsAt(tokens, end));
  end += verb?.length ?? 0;

  const verbBefore = previous === "add" || previous === "ask";
  const joined = previous === "joiner" || previous === "also";
  return verbBefore || verb || trailing || (joined && counted) ? end : null;
}

/** The parts of a reply, or null if some of it is not understood or it breaks off. */
function partsOf(tokens: string[]): Set<Part> | null {
  const parts = new Set<Part>();
  let previous: Part | undefined;
  for (let i = 0; i < tokens.length; ) {
    const known = phraseAt(tokens, i);
    if (known) {
      i += known.words.length;
      if (known.part === "filler" || known.part === "too") continue;
      previous = known.part;
      parts.add(previous);
      continue;
    }
    const end = dishRequestEnd(tokens, i, previous);
    if (end === null) return null;
    previous = "more";
    parts.add(previous);
    i = end;
  }
  return previous === "joiner" || previous === "ask" ? null : parts;
}

/** "Shall I empty it and start again?" answered in its own words. Only there do they mean yes. */
const START_AGAIN =
  /(?<![\p{L}\p{M}])(?:(?:empty|clear) (?:it|that|the (?:ticket|cart))|start (?:again|over|afresh|fresh|a new (?:one|ticket))|naya (?:ticket )?(?:shuru|start) (?:karo|kar ?do))(?![\p{L}\p{M}])/giu;

const ONLY_THUMBS_UP = /^\s*(?:(?:👍|👌|✅|✔)\p{Emoji_Modifier}?\uFE0F?\s*)+$/u;

/** Whether "both" or "one of each" means exactly the dishes in the question. */
const MEANS_THEM_ALL: [Part, (quantities: number[]) => boolean][] = [
  ["both", (quantities) => quantities.length === 2],
  ["all", (quantities) => quantities.length >= 2],
  ["each", (quantities) => quantities.length >= 2 && quantities.every((n) => n === 1)],
];

function approvalOf(parts: Set<Part>, quantities: number[]): Approval {
  const verb = parts.has("add") || parts.has("ask");
  const refersBack = (["it", "both", "all", "each"] as const).some((part) => parts.has(part));
  // "add it" agrees to what was asked. "add a coke" does not.
  const agreed = parts.has("agree") || (verb && refersBack);
  if (parts.has("more")) return agreed ? "yes_and_more" : "other";

  const exact = MEANS_THEM_ALL.every(([part, fits]) => !parts.has(part) || fits(quantities));
  if (!exact) return verb || parts.has("agree") ? "yes_and_more" : "other";
  // The question named the dishes, so "both please" answers it. "That" alone could mean anything.
  const namesThem = (["both", "all", "each"] as const).some((part) => parts.has(part));
  if (verb) return "yes";
  if ((parts.has("agree") || namesThem) && !parts.has("hedge")) return "yes";
  return parts.has("soft") || parts.has("hedge") ? "unclear" : "other";
}

/** `quantities` are those of the dishes in the question, so "add both" can be held against them. */
export function readApproval(
  said: string,
  quantities: number[],
  kind: "over_budget" | "replace_cart" = "over_budget",
): Approval {
  const text = kind === "replace_cart" ? said.replace(START_AGAIN, "add it") : said;
  const reply = readReply(text);
  if (reply !== "other") return reply;
  if (ONLY_THUMBS_UP.test(text)) return "yes";
  const tokens = tokenize(text);
  // A question, a trailing "…" or a 👎 is not agreement, whatever words come with it.
  if (!isPlain(text) || isLaughter(tokens)) return "other";
  const parts = partsOf(tokens);
  return parts ? approvalOf(parts, quantities) : "other";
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
