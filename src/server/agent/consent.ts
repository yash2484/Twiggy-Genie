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
  "go ahead",
  "go for it",
  "do it",
  "place it",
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

/** Words that add politeness or emphasis but never change what is being agreed to. */
const PADDING = new Set([
  "please",
  "pls",
  "plz",
  "thanks",
  "thank",
  "you",
  "genie",
  "bro",
  "bhai",
  "yaar",
  "now",
  "then",
  "it",
  "that",
  "just",
  "and",
  "so",
  "abhi",
]);

/** Longest first, so "order kar do" is taken whole and not read as "kar do" with a stray word. */
const byLength = (phrases: string[]) =>
  phrases.map((phrase) => phrase.split(" ")).sort((a, b) => b.length - a.length);
const YES_PHRASES = byLength(YES);
const NO_PHRASES = byLength(NO);

/** What may sit around a yes without changing it. Any other symbol, such as 👎 or ❌, might. */
const HARMLESS =
  /[\p{L}\p{M}\p{N}\s.,!'"’‘“”…;:()\-–—₹।]|👍|👌|🙏|😊|🙂|😀|😃|😄|😁|😋|🤤|🎉|✅|✔|❤|\p{Emoji_Modifier}/gu;

function tokenize(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}₹?]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** True when the tokens are nothing but these phrases and padding, with at least one phrase. */
function madeOf(tokens: string[], phrases: string[][]): boolean {
  let matched = false;
  for (let i = 0; i < tokens.length; ) {
    const phrase = phrases.find((words) => words.every((word, k) => tokens[i + k] === word));
    if (phrase) {
      matched = true;
      i += phrase.length;
    } else if (PADDING.has(tokens[i] ?? "")) {
      i += 1;
    } else {
      return false;
    }
  }
  return matched;
}

export function readReply(text: string): Reply {
  const tokens = tokenize(text);
  // A question is never consent: "ok?" asks for something, it does not agree to it.
  if (tokens.some((token) => token.includes("?"))) return "other";
  // "ha" is a Hinglish yes. "ha ha" is laughter.
  if (/\bha ha\b/.test(tokens.join(" "))) return "other";
  if (madeOf(tokens, YES_PHRASES)) return text.replace(HARMLESS, "") === "" ? "yes" : "other";
  if (madeOf(tokens, NO_PHRASES)) return "no";
  return "other";
}
