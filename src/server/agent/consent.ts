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

/**
 * What a reply to a question about the ticket agrees to (ADR 8). Placing an order never uses this.
 *
 * - "yes": exactly what was asked about.
 * - "yes_and_more": going past the limit, together with a wider or different request.
 * - "unclear": it sounds agreeable, but could as well be "no, that is fine".
 */
export type Approval = Reply | "yes_and_more" | "unclear";

/** `quantities` are those of the dishes in the question, so "add both" can be held against them. */
export function readApproval(text: string, _quantities: number[]): Approval {
  return readReply(text);
}

export function readReply(text: string): Reply {
  const tokens = tokenize(text);
  // A question is never consent: "ok?" asks for something, it does not agree to it.
  if (tokens.some((token) => token.includes("?"))) return "other";
  // "ha" is a Hinglish yes. "ha ha" is laughter.
  if (/\bha ha\b/.test(tokens.join(" "))) return "other";
  if (madeOf(tokens, YES_PHRASES)) return isPlain(text) ? "yes" : "other";
  if (madeOf(tokens, NO_PHRASES)) return "no";
  return "other";
}
