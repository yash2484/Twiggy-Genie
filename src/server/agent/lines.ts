import type { Order, Quote } from "@/contract/tools";
import { formatRupees, rupeesToPaise } from "@/domain/money";

/**
 * Sentences the host says itself. Anything about money, consent or whether an order exists is
 * written here from the server's answer, never by the model.
 */
export type Language = "english" | "hinglish";

const HINGLISH =
  /(?<!\p{L})(hai|hain|hoon|kuch|kuchh|mujhe|mujhko|chahiye|chaiye|karo|kardo|kar|do|bhej|khana|khaana|teekha|tikha|nahi|nahin|haan|aur|ka|ki|ke|kya|kaha|kahan|wala|wali|bhookh|bhook|sasta|jaldi|mera|meri|yaar|accha|acha|abhi|mangwa|manga|dikhao|batao|thoda|zyada)(?!\p{L})/giu;
/** Words above that are also English. Alone they prove nothing. */
const ALSO_ENGLISH = new Set(["do", "ha", "ka", "ki", "ke", "kar"]);

/** Newest message first. A bare "ok" says nothing, so the last telling message decides. */
export function readLanguage(newestFirst: string[]): Language {
  for (const text of newestFirst) {
    if (/\p{Script=Devanagari}/u.test(text)) return "hinglish";
    const hits = [...text.matchAll(HINGLISH)].map(([word]) => word.toLowerCase());
    if (hits.some((word) => !ALSO_ENGLISH.has(word))) return "hinglish";
    if (text.trim().split(/\s+/).length >= 3) return "english";
  }
  return "english";
}

const money = (rupees: number) => formatRupees(rupeesToPaise(rupees));

const items = (quote: Pick<Quote, "items">) =>
  quote.items.map((item) => `${item.quantity} × ${item.name}`).join(", ");

/** The limit covers the user's own dishes. In a group order, friends' dishes carry a name. */
const ownTotal = (quote: Pick<Quote, "items">) =>
  quote.items
    .filter((item) => item.for === undefined)
    .reduce((sum, item) => sum + item.line_total, 0);

/** "A, B and C" */
const list = (names: string[], and: string) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`;

interface PricedDish {
  name: string;
  quantity: number;
  price: number;
}

/** The price is for one, so with more than one of a dish it has to say so. */
const priced = (dishes: PricedDish[], each: string) =>
  dishes.map(({ name, quantity, price }) =>
    quantity === 1 ? `${name} (${money(price)})` : `${name} (${money(price)}${each})`,
  );

export type Lines = {
  askToPlace: (quote: Quote) => string;
  askAgain: (quote: Quote) => string;
  placed: (order: { total: number; restaurant_name: string; eta_minutes: number }) => string;
  notPlaced: string;
  /** Said to a no that comes after the ticket's own button has placed the order. */
  placedAnyway: (order: Order) => string;
  quoteChanged: string;
  placeUnknown: string;
  alreadyPlaced: string;
  leftOut: string;
  keptCart: string;
  /** Dishes dearer than the user asked for. A statement: `addAnyway` asks. */
  overPrice: (dishes: PricedDish[], limit: number) => string;
  /** No names when the sentence before this one said them. */
  overTotal: (names: string[], sum: { total: number; limit: number }) => string;
  addAnyway: (dishes: number) => string;
  addThen: (names: string[]) => string;
  /** No names when there are too many to say. */
  askReplaceCart: (from: string, to: string, names: string[]) => string;
  startOverThen: (to: string, names: string[]) => string;
  added: (names: string[]) => string;
  /** `why` is the service's own sentence. */
  notAdded: (names: string[], why: string) => string;
  unnamedDish: string;
  offline: string;
  limit: string;
  lost: string;
  broke: string;
  stopped: string;
  allergyNotSaved: string;
  questionNotSaved: string;
  yes: { place: string; goAhead: string };
  no: string;
};

export const LINES: Record<Language, Lines> = {
  english: {
    askToPlace: (quote) =>
      `${items(quote)} from ${quote.restaurant.name}: ${money(quote.total)}, about ${quote.eta_minutes} min. Shall I place the order?`,
    askAgain: (quote) =>
      quote.reconfirm_reasons.includes("OVER_BUDGET")
        ? `Nothing is ordered yet. ${money(ownTotal(quote))} is over your limit, so I need a second yes. Place it?`
        : `Nothing is ordered yet. ${money(quote.total)} is above ₹2,000, so I need a second yes. Place it?`,
    placed: (order) =>
      `Ordered. ${money(order.total)} from ${order.restaurant_name}, about ${order.eta_minutes} min. You can cancel until the kitchen starts cooking.`,
    notPlaced:
      "Okay, I have not ordered anything. Your ticket is still here if you want to change it.",
    placedAnyway: (order) =>
      order.status === "CANCELLED"
        ? `Your order from ${order.restaurant_name} is cancelled, so nothing is coming.`
        : `Your order from ${order.restaurant_name} has already gone through. ${
            order.cancellable
              ? "If you do not want it, tell me to cancel it before the kitchen starts cooking."
              : "The kitchen has started on it, so it can no longer be cancelled."
          }`,
    quoteChanged: "I did not order, because that quote no longer holds.",
    placeUnknown:
      "I lost the connection and cannot tell whether that went through. Check Orders before trying again.",
    alreadyPlaced: "That order went through, but I could not load it. You can follow it in Orders.",
    leftOut: "Okay, I left it out. Your ticket has not changed.",
    keptCart: "Okay, I kept your ticket as it was.",
    overPrice: (dishes, limit) => {
      const [only, another] = dishes;
      return only && !another
        ? `${only.name} is ${money(only.price)}${only.quantity === 1 ? "" : " each"}, over the ${money(limit)} you asked for.`
        : `${list(priced(dishes, " each"), "and")} are over the ${money(limit)} you asked for.`;
    },
    overTotal: (names, { total, limit }) =>
      `${list(names, "and") || "That"} would bring it to ${money(total)}, which is ${money(total - limit)} over your ${money(limit)} limit.`,
    addAnyway: (dishes) => `Add ${["it", "both"][dishes - 1] ?? "them all"} anyway?`,
    addThen: (names) => `Shall I add ${list(names, "and")}, then?`,
    askReplaceCart: (from, to, names) =>
      `Your ticket has dishes from ${from}, and one order covers one restaurant. Shall I empty it and start again at ${to}${names.length > 0 ? ` with ${list(names, "and")}` : ""}?`,
    startOverThen: (to, names) =>
      `Shall I empty the ticket and add ${list(names, "and")} from ${to}, then?`,
    added: (names) => `Added ${list(names, "and")}.`,
    notAdded: (names, why) => `I could not add ${list(names, "and")}. ${why}`,
    unnamedDish: "that dish",
    offline:
      "I'm offline right now, so I can't look anything up. Explore and your ticket still work, and you can order from there.",
    limit:
      "You have used up today's messages with me. Explore and your ticket still work, and you can order from there.",
    lost: "I got lost on that one. Could you say it another way?",
    broke: "Something broke on my side. Your ticket is safe. Please try that again.",
    stopped: "I stopped before I was done. Check your ticket, then tell me what you still want.",
    allergyNotSaved:
      "I could not save that allergy, so dishes with it are not ruled out yet. Please add it on your profile before you order.",
    questionNotSaved:
      "That question may not have been saved. If I do not act on your answer, please ask me again.",
    yes: { place: "Yes, place it", goAhead: "Yes, go ahead" },
    no: "No thanks",
  },
  hinglish: {
    askToPlace: (quote) =>
      `${quote.restaurant.name} se ${items(quote)}: ${money(quote.total)}, lagbhag ${quote.eta_minutes} min. Order kar doon?`,
    askAgain: (quote) =>
      quote.reconfirm_reasons.includes("OVER_BUDGET")
        ? `Abhi order nahi hua. ${money(ownTotal(quote))} aapki limit se zyada hai, isliye ek baar aur haan chahiye. Order kar doon?`
        : `Abhi order nahi hua. ${money(quote.total)}, ₹2,000 se zyada hai, isliye ek baar aur haan chahiye. Order kar doon?`,
    placed: (order) =>
      `Order ho gaya. ${order.restaurant_name} se ${money(order.total)}, lagbhag ${order.eta_minutes} min. Kitchen shuru hone tak cancel kar sakte hain.`,
    notPlaced:
      "Theek hai, kuch order nahi kiya. Aapka ticket yahin hai, jo badalna ho bata dijiye.",
    placedAnyway: (order) =>
      order.status === "CANCELLED"
        ? `${order.restaurant_name} wala order cancel ho chuka hai, kuch nahi aa raha.`
        : `${order.restaurant_name} se aapka order ho chuka hai. ${
            order.cancellable
              ? "Nahi chahiye to kitchen shuru hone se pehle 'cancel kar do' bol dijiye."
              : "Kitchen ne shuru kar diya hai, isliye ab cancel nahi ho sakta."
          }`,
    quoteChanged: "Maine order nahi kiya, kyunki woh quote ab valid nahi hai.",
    placeUnknown:
      "Connection toot gaya aur pata nahi order hua ya nahi. Dobara try karne se pehle Orders check kar lijiye.",
    alreadyPlaced: "Woh order ho gaya hai, bas abhi khul nahi raha. Orders mein dekh lijiye.",
    leftOut: "Theek hai, nahi daala. Ticket waisa hi hai.",
    keptCart: "Theek hai, purana ticket waisa hi rakha hai.",
    overPrice: (dishes, limit) => {
      const [only, another] = dishes;
      return only && !another
        ? `${only.name} ${money(only.price)} ka${only.quantity === 1 ? "" : " ek"} hai, aur aapne ${money(limit)} tak kaha tha.`
        : `${list(priced(dishes, " ka ek"), "aur")}, yeh ${money(limit)} se zyada ke hain.`;
    },
    overTotal: (names, { total, limit }) =>
      `${names.length > 0 ? `${list(names, "aur")} ke saath total` : "Total"} ${money(total)} ho jayega, yaani aapki ${money(limit)} ki limit se ${money(total - limit)} zyada.`,
    addAnyway: (dishes) => `Phir bhi ${["", "dono "][dishes - 1] ?? "sab "}add kar doon?`,
    addThen: (names) => `Toh ${list(names, "aur")} add kar doon?`,
    askReplaceCart: (from, to, names) =>
      `Aapke ticket mein ${from} ka khana hai, aur ek order ek hi restaurant se hota hai. Use hata kar ${to} se ${names.length > 0 ? `${list(names, "aur")} ke saath ` : ""}naya ticket shuru karoon?`,
    startOverThen: (to, names) =>
      `Toh ticket khaali karke ${to} se ${list(names, "aur")} add kar doon?`,
    added: (names) => `${list(names, "aur")} add kar diya.`,
    notAdded: (names, why) => `${list(names, "aur")} add nahi ho paya. ${why}`,
    unnamedDish: "woh dish",
    offline:
      "Abhi main offline hoon, isliye kuch dhoondh nahi paunga. Explore aur ticket chal rahe hain, wahan se order ho jayega.",
    limit:
      "Aaj ke messages khatam ho gaye. Explore aur ticket chal rahe hain, wahan se order ho jayega.",
    lost: "Yeh samajh nahi aaya. Thoda alag tareeke se bataiye?",
    broke: "Meri taraf kuch toot gaya. Ticket safe hai. Ek baar phir try kijiye.",
    stopped: "Baat beech mein ruk gayi. Ticket dekh lijiye, phir bataiye aur kya chahiye.",
    allergyNotSaved:
      "Yeh allergy save nahi ho payi, isliye woh dishes abhi hati nahi hain. Order karne se pehle ise apni profile mein add kar lijiye.",
    questionNotSaved:
      "Shayad yeh sawaal save nahi hua. Agar aapke jawab par kuch na ho, toh ek baar phir puchh lijiye.",
    yes: { place: "Haan, order kar do", goAhead: "Haan, kar do" },
    no: "Nahi",
  },
};
