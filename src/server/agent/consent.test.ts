import { describe, expect, it } from "vitest";
import { type Approval, readApproval, readReply, readStartAgain } from "./consent";

describe("readReply", () => {
  it.each([
    "yes",
    "Yes!",
    "YES PLEASE",
    "yes, place the order",
    "ok go ahead",
    "yeah sure, do it",
    "confirm",
    "Yes, that is right. Go ahead.",
    "haan",
    "haan bhai, order kar do",
    "kar do na",
    "theek hai, bhej do",
    "हाँ, ऑर्डर कर दो",
    "👍 yes",
    "yes 👍🏽",
    "ok ✅",
    "haan ji 🙏",
    "yes :)",
    "yes ❤️",
    "ok then",
    "yes, thank you",
    "haan, abhi kar do",
    "Yes, just place it.",
    "ok... go ahead",
    // The buttons Genie offers.
    "Yes, place it",
    "Yes, go ahead",
    "Haan, order kar do",
    "Haan, kar do",
    // What someone typed when a real model asked about the budget.
    "yes that's fine",
    "Yes, that is ok",
    "ok fine",
  ])("takes %j as a yes", (text) => expect(readReply(text)).toBe("yes"));

  it.each([
    "yes, make it two",
    "yes but swap the paneer",
    "yes 2",
    "ok but less spicy",
    "sure, and add a lassi",
    "haan lekin do kar do plate",
    // "do" is two, so this means "yes, make it two".
    "haan do kar do",
    "ha ha",
    "yes?",
    "ok?",
    "ok？",
    "haan؟",
    "yes 👎",
    "ok ❌",
    "sure 🙄",
    "yes 🚫",
    // Unhappy, or not finished yet.
    "yes :(",
    "yes and",
    "yes and then",
    "ok so",
    "yes, just",
    "yes…",
    "yes...",
    "yes….",
    "yes…!",
    "yes…।",
    "yes . . .",
    "yes,",
    "ok -",
    "ok:",
    "is it spicy",
    // On its own this is as often a polite no.
    "that's fine",
    "that's ok",
    "fine",
    "yes yes no",
    "order kar do biryani",
    "place the order for someone else",
    "I said yes to the other one",
    "dont say yes",
    "",
    "   ",
    "👍",
    "2",
  ])("does not take %j as a yes", (text) => expect(readReply(text)).not.toBe("yes"));

  it.each([
    "no",
    "No thanks",
    "wait",
    "nahi bhai",
    "cancel it please",
    "ruko",
    "नहीं",
    "don't order",
    "no that's fine",
  ])("takes %j as a no", (text) => expect(readReply(text)).toBe("no"));

  it("treats a no with a new request as a change", () => {
    expect(readReply("no, make it less spicy")).toBe("other");
    expect(readReply("cancel the dosa")).toBe("other");
  });
});

describe("readApproval", () => {
  /** One dish, two of one each, one of one and two of another, three of one each. */
  const SHAPES = [[1], [1, 1], [1, 2], [1, 1, 1]];
  const read = (text: string) =>
    SHAPES.map(
      (quantities) =>
        readApproval(
          text,
          quantities.map((quantity) => ({ name: "", quantity })),
        ).reply,
    );
  type Word = Approval["reply"];
  const always = (word: Word) => SHAPES.map(() => word);

  it.each([
    "yes",
    "Yes, go ahead",
    "haan ji 🙏",
    "yes that's fine",
    "ok fine",
    "kar do",
    "हाँ, ऑर्डर कर दो",
  ])("keeps %j a yes", (text) => expect(read(text)).toEqual(always("yes")));

  it.each(["no", "No thanks", "nahi bhai", "no that's fine", "रहने दो"])("keeps %j a no", (text) =>
    expect(read(text)).toEqual(always("no")),
  );

  it.each([
    "add it",
    "add it anyway",
    "add anyway",
    "yes add it",
    "Yes, add it anyway.",
    "go over",
    "yes go over the limit",
    "its alright, add it",
    "It's all right, add it",
    "thats fine go ahead and add it",
    "ok add it 👍",
    "yes please add it to the cart",
    "sure, add that",
    "haan add kar do",
    "daal do",
    "phir bhi daal do",
    "haan daal do na",
    "theek hai add kardo",
    "koi baat nahi, daal do",
    "isko add kar do",
    "sure, i want it",
    "its alright go ahead",
    "हाँ डाल दो",
    "👍",
    "👍🏽",
    "👌 ✅",
    "sure why not",
    "yes thats okay with me",
    "im okay with going over",
    "i dont mind going over",
    "works for me",
  ])("takes %j as a yes to what was asked", (text) => expect(read(text)).toEqual(always("yes")));

  const Y = "yes";
  const M = "yes_and_more";
  const O = "other";
  it.each<[string, Word[]]>([
    ["add both", [M, Y, Y, O]],
    ["yes, add both anyway", [M, Y, Y, O]],
    ["its alright, add both", [M, Y, Y, O]],
    ["add them both", [M, Y, Y, O]],
    ["haan dono", [M, Y, Y, O]],
    // The question named the dishes, so naming how many is an answer to it.
    ["both", ["other", Y, Y, "other"]],
    ["both please", ["other", Y, Y, "other"]],
    ["dono", ["other", Y, Y, "other"]],
    ["its fine, both please", ["other", Y, Y, "other"]],
    ["one of each please", ["other", Y, "other", Y]],
    ["okay do both", [M, Y, Y, O]],
    ["dono daal do", [M, Y, Y, O]],
    ["दोनों डाल दो", [M, Y, Y, O]],
    ["add them", [M, Y, Y, Y]],
    ["add them all", [M, Y, Y, Y]],
    ["yes add all of them", [M, Y, Y, Y]],
    ["sab daal do", [M, Y, Y, Y]],
    ["sab kar do", [M, Y, Y, Y]],
    ["add one of each", [M, Y, O, Y]],
    ["its alright, add one of each", [M, Y, O, Y]],
    ["ek ek daal do", [M, Y, O, Y]],
    ["एक एक डाल दो", [M, Y, O, Y]],
  ])("holds %j against the dishes in the question", (text, expected) =>
    expect(read(text)).toEqual(expected),
  );

  it.each([
    "yes, and a coke too",
    "yes add it and also get me a raita",
    "haan aur ek coke bhi",
    "haan coke bhi daal do",
    "haan daal do aur ek lassi bhi",
    "yes, make it two",
    "haan do kar do",
    "sure, and add a lassi",
    "ok i want a lassi too",
    "ok add it and a gulab jamun too",
    "its alright add it and a raita as well",
    "add it and one more coke",
    "yes and 2 cokes",
    "yes and order a masala chaas",
    "yes and a plate of momos",
    "हाँ और एक कोक भी",
  ])("takes %j as a yes and more", (text) => expect(read(text)).toEqual(always("yes_and_more")));

  it.each([
    "its alright",
    "it's fine",
    "thats ok",
    "That is okay.",
    "alright",
    "fine",
    "hmm",
    "hmm ok",
    "ok whatever",
    "whatever",
    "koi baat nahi",
    "कोई बात नहीं",
  ])("cannot tell from %j", (text) => expect(read(text)).toEqual(always("unclear")));

  it.each([
    // Questions.
    "add it?",
    "is it spicy?",
    "ok, how much is it",
    "yes and what is the total",
    "haan kitna hua",
    // Refusals, hedges and replacements.
    "add a cheaper one",
    "ok show me something else",
    "yes but not the salad",
    "no add the other one",
    "no, add it",
    "its alright, leave it",
    "dont add it",
    "add only one",
    "just add a coke",
    "just the total",
    "add it without the raita",
    "add it except the salad",
    "yes add it instead of the salad",
    "yes add it and remove the coke",
    "yes and a smaller one",
    "ok add something less spicy",
    "rather not",
    "wait, add it",
    "add it later",
    "ok but add it tomorrow",
    "yes if it is under 500",
    "maybe add it",
    "too expensive",
    "haan mehnga bhi hai",
    "haan lekin sasta wala",
    "nahi add mat karo",
    "sirf salad daal do",
    "kam wala daal do",
    "salad hata do",
    "haan isko badal do",
    "haan aur kuch dikhao",
    "मत डालो",
    "हाँ लेकिन सलाद हटा दो",
    "कुछ सस्ता",
    // A new dish, with no yes to the ones asked about.
    "add a coke",
    "and a coke too",
    "get me a raita",
    "coke bhi daal do",
    "ek coke mangwa do",
    "its alright, add a coke",
    "make it two",
    "add one more",
    // Stopping, or asking to be shown something.
    "haan band kar do",
    "yes, order cancelled",
    "ok give me options",
    "ok i want the menu",
    "ok give me",
    "ok give me a minute",
    // Not finished, not a yes, or not understood.
    "yes…",
    "add it...",
    "yes and",
    "yes and then",
    "yes and also",
    "ok so",
    "haan ek minute",
    "yes one sec",
    "add it 👎",
    "add it :(",
    "ha ha",
    "ha ha add it",
    "it",
    "thank you",
    "",
    "👎",
    "😋",
  ])("leaves %j to the model", (text) => expect(read(text)).toEqual(always("other")));

  // "Yes, add a coke" could be the coke in place of what was asked about.
  it.each([
    "yes add a coke",
    "ok add a lighter one",
    "ok add either",
    "yes add the cheap one",
    "ok add half",
    "ok add salad alone",
    "ok give me a dessert",
  ])("does not take %j as a yes to everything", (text) =>
    expect(read(text)).toEqual(always("other")),
  );

  const ASKED = [
    { name: "Quinoa Salad (Regular)", quantity: 1 },
    { name: "Sprouts Chaat (Combo)", quantity: 1 },
  ];
  it.each<[string, Approval]>([
    ["yes, add the salad", { reply: "yes", only: [0] }],
    ["add the chaat", { reply: "yes", only: [1] }],
    ["haan salad daal do", { reply: "yes", only: [0] }],
    ["ok give me the quinoa salad", { reply: "yes", only: [0] }],
    ["yes the sprouts chaat", { reply: "yes", only: [1] }],
    ["yes add the salad and a coke", { reply: "yes_and_more", only: [0] }],
    ["yes add the salad and the chaat", { reply: "yes", only: [0, 1] }],
    ["yes add both", { reply: "yes" }],
    ["yes, just the salad", { reply: "yes", only: [0] }],
    ["yes the salad only", { reply: "yes", only: [0] }],
    ["add the chaat one", { reply: "yes", only: [1] }],
    ["ill take the salad", { reply: "yes", only: [0] }],
    ["i'll take both", { reply: "yes" }],
    ["lets go with both", { reply: "yes" }],
    ["yes and fries", { reply: "yes_and_more" }],
    ["yes the salad, and fries", { reply: "yes_and_more", only: [0] }],
    ["its okay to go over", { reply: "yes" }],
    ["yes only", { reply: "other" }],
    ["only add the chaat", { reply: "yes", only: [1] }],
    // Yes to both, or to the salad only? The model can ask.
    ["yes, and the salad", { reply: "other" }],
    ["forget the limit and the salad", { reply: "other" }],
    ["limit chhodo aur salad daal do", { reply: "yes", only: [0] }],
    ["budget chhodo aur salad add kar do", { reply: "yes", only: [0] }],
    ["theek hai aur salad daal do", { reply: "yes", only: [0] }],
    ["add also the salad", { reply: "yes", only: [0] }],
    ["haan phir chaat bhi daal do", { reply: "yes", only: [1] }],
    ["ok so add both", { reply: "yes" }],
    ["sure that nice salad too", { reply: "other" }],
    ["yes, and a paneer salad too", { reply: "yes_and_more" }],
    ["add it and a lassi under 100", { reply: "yes_and_more" }],
    ["yes add the salad and the soup under 400", { reply: "other" }],
    ["yes, and a drink under 100", { reply: "yes_and_more" }],
    ["haan aur ek lassi bhi 100 ke andar", { reply: "yes_and_more" }],
    ["and the salad", { reply: "other" }],
    ["go ahead and add the salad", { reply: "yes", only: [0] }],
    ["yes go ahead and add the salad and the chaat", { reply: "yes", only: [0, 1] }],
    ["go over the limit and add the chaat", { reply: "yes", only: [1] }],
    ["remove the limit, add both", { reply: "yes" }],
    ["no limit, add both", { reply: "other" }],
    ["yes add another salad", { reply: "other" }],
    ["yes add both the salad and the chaat", { reply: "yes", only: [0, 1] }],
    ["just the salad then", { reply: "other" }],
    ["yes but not the salad", { reply: "other" }],
    ["the salad has nuts", { reply: "other" }],
  ])("reads which of the two %j picks", (text, expected) =>
    expect(readApproval(text, ASKED)).toEqual(expected),
  );

  it.each(["yes add both", "yes add them"])("takes %j as both of one dish", (text) =>
    expect(readApproval(text, [{ name: "Mango Lassi", quantity: 2 }])).toEqual({ reply: "yes" }),
  );

  it.each(["go ahead and add the lassi", "yes and the lassi", "yes add the lassi"])(
    "takes %j as a yes to the one dish in the question",
    (text) => expect(readApproval(text, [{ name: "Mango Lassi", quantity: 1 }]).reply).toBe("yes"),
  );

  // They want to stay within the limit, or have no money for it.
  it.each([
    "get everything under 400",
    "get it all under 400",
    "get both under 400",
    "put everything under 400",
    "get them all within 400",
    "add it, under 400",
    "yes, under 400",
    "yes, under 400, and a coke",
    "dono 400 ke andar daal do",
    "yes and stay under 400",
    "add both and stay within limits",
    "never mind, budget",
    "no budget yaar",
    "no budget",
    "no, budget",
    "budget rehne do",
  ])("does not go over the limit on %j", (text) =>
    expect(["no", "other"]).toEqual(expect.arrayContaining(read(text))),
  );

  it("does not guess between two dishes that share the name", () => {
    const bowls = [
      { name: "Chicken Bowl (Regular)", quantity: 1 },
      { name: "Paneer Bowl (Regular)", quantity: 1 },
    ];
    expect(readApproval("yes add the bowl", bowls).reply).toBe("other");
  });

  it.each([
    "forget the limit, add it",
    "ignore the limit",
    "the limit doesnt matter, go ahead",
    "just add it",
  ])("takes %j as a yes to going over", (text) => expect(read(text)).toEqual(always("yes")));

  it.each([
    "yes, empty it",
    "empty it and start again",
    "start over",
    "ok start a new one",
    "haan naya shuru karo",
    "haan khali kar do",
    "yes, replace it",
    "yes",
  ])("takes %j as a yes to starting again, and only to that", (text) => {
    expect(readStartAgain(text)).toBe("yes");
    if (text !== "yes") expect(read(text)).toEqual(always("other"));
  });

  it.each([
    "yes add it",
    "yes, empty it and add that",
    "go ahead and add it",
    "yes and add it",
    "empty it and add it",
    "khali kar do aur ye daal do",
  ])("takes %j as a yes to starting again with the new dish", (text) =>
    expect(readStartAgain(text)).toBe("yes"),
  );

  // They have a ticket ready to order. A yes would empty it, or put more on it.
  it.each(["place the order", "order now", "place my order please", "order kar do", "place it"])(
    "does not take %j as an answer about the ticket",
    (text) => {
      expect(readStartAgain(text)).toBe("other");
      expect(read(text)).toEqual(always("other"));
    },
  );

  it.each(["forget the limit", "go over the limit", "remove the limit, add it"])(
    "does not empty a ticket on %j, which is about a limit",
    (text) => expect(readStartAgain(text)).not.toBe("yes"),
  );

  // They may want both dishes, and a yes would throw the first one away.
  it.each([
    "add it too",
    "add that as well",
    "add that also",
    "add it to my ticket",
    "add it",
    "yes add it too",
    "yes add it to my ticket",
    "yes add both",
    "yes and that",
    "yes and also add it",
    "yes, add this and that",
    "haan aur ye",
  ])("asks again before it empties a ticket on %j", (text) =>
    expect(readStartAgain(text)).toBe("unclear"),
  );

  it.each([
    "yes, and add something sweet too",
    "yes and something to drink",
    "ok add something spicy as well",
    "haan aur kuch meetha bhi",
    "haan, aur kuch thanda bhi daal do",
    "हाँ और कुछ मीठा भी",
  ])("takes %j as a yes, and a wish with no name", (text) =>
    expect(read(text)).toEqual(always("yes_and_more")),
  );

  it.each([
    "yes and something else",
    "yes and something cheaper",
    "ok and forget it",
    "yes and forget the salad",
    "yes and something less spicy",
    "yes, something sweet",
    "add something sweet",
    "something sweet instead",
    "haan aur kuch nahi",
    "haan kuch aur",
    "ok something else",
    "yes but something sweet",
  ])("does not take %j as a yes", (text) => expect(read(text)).toEqual(always("other")));

  it.each(["dont empty it", "empty it?", "no, dont start again", "start again but keep the dosa"])(
    "does not start again on %j",
    (text) => expect(["no", "other"]).toContain(readStartAgain(text)),
  );

  it("does not widen what places an order", () => {
    expect(readReply("yes add it")).toBe("other");
    expect(readReply("its alright")).toBe("other");
  });
});

/** Every sentence these make together. One wording that falls through asks the same question for ever. */
const sentences = (...lists: string[][]) =>
  lists.reduce((made, list) => made.flatMap((start) => list.map((end) => `${start}${end}`)), [""]);

describe("ordinary sentences about a salad and a chaat", () => {
  const ASKED = [
    { name: "Quinoa Salad (Regular)", quantity: 1 },
    { name: "Sprouts Chaat (Combo)", quantity: 1 },
  ];
  const VERBS = "add,put,include,get me,lets add,lets go with,ill take,i want,give me,you can add";
  const verbs = VERBS.split(",");
  const readings = (texts: string[]) => {
    const found: Record<string, string> = {};
    for (const text of texts) {
      const approval = readApproval(text, ASKED);
      const only = "only" in approval ? ` ${approval.only}` : "";
      found[`${approval.reply}${only}`] ??= text;
    }
    return found;
  };
  const starts = ["", "yes ", "ok, ", "go ahead and ", "its fine, ", "forget the limit and "];

  it("agree to both", () => {
    const both = [" it", " both", " them", " both dishes", " everything", " them to my ticket"];
    expect(Object.keys(readings(sentences(starts, verbs, both)))).toEqual(["yes"]);
  });

  it("agree to one", () => {
    const one = [" the salad", " salad", " only the salad", " the quinoa salad", " the salad one"];
    expect(Object.keys(readings(sentences(starts, verbs, one)))).toEqual(["yes 0"]);
  });

  it("agree to one in Hinglish, whatever comes before it", () => {
    const before = [
      "",
      "haan ",
      "theek hai aur ",
      "limit chhodo aur ",
      "budget chhodo, ",
      "ok phir ",
    ];
    const one = ["salad daal do", "salad add kar do", "sirf salad daal do", "salad bhi daal do"];
    expect(Object.keys(readings(sentences(before, one)))).toEqual(["yes 0"]);
  });

  it("agree to nothing when they want to stay within the limit", () => {
    const dishes = [" it", " both", " everything", " the salad", " the salad and the chaat"];
    const within = [" under 400", " within 400", " 400 ke andar", " in my budget", " for less"];
    expect(Object.keys(readings(sentences(starts, verbs, dishes, within)))).toEqual(["other"]);
  });

  it("agree to nothing when they refuse, wait or want something else", () => {
    const dishes = [" it", " both", " the salad"];
    const refusals = ["dont ", "yes but dont ", "maybe ", "should i ", "never ", "stop, dont "];
    const endings = ["?", " later", " but not the chaat", " if its cheap", " and remove the bowl"];
    const others = [" a coke", " something else", " a lighter one", " either", " neither"];
    const texts = [
      ...sentences(refusals, verbs, dishes),
      ...sentences(starts, verbs, dishes, endings),
      ...sentences(["", "yes ", "ok, ", "its fine, "], verbs, others),
    ];
    expect(Object.keys(readings(texts))).toEqual(["other"]);
  });
});
