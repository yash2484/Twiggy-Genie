import { describe, expect, it } from "vitest";
import { LIMIT_MARK, markLimits, raisedLimit, statedLimit } from "./stated-limit";

describe("statedLimit", () => {
  it.each([
    ["dinner under 500 and add a salad", 500, "meal"],
    ["under 300 and also vegetarian", 300, "dish"],
    // These change a limit they gave before, so they are about whatever that was about.
    ["make it 500 and add a lassi", 500, "same"],
    ["make it 1100 then", 1100, "same"],
    ["make it 1100 instead of 400", 1100, "same"],
    ["my limit is 1100 now", 1100, "meal"],
    ["increase the limit to 1100 and add both", 1100, "same"],
    ["raise it to 2k", 2000, "same"],
    ["limit 1100 kar do", 1100, "meal"],
    ["1100 tak chalega", 1100, "same"],
    ["1100 is fine", 1100, "same"],
    ["up to 1100 is ok", 1100, "same"],
    ["i can go up to 1100", 1100, "meal"],
    ["1100 kar do", 1100, "same"],
    ["my budget is 1100 now", 1100, "meal"],
    ["my limit is 200 per dish", 200, "dish"],
    ["change the limit to 200", 200, "same"],
    ["I meant 400 each", 400, "dish"],
  ])("reads %j as %i, %s", (text, rupees, per) =>
    expect(statedLimit(text)).toMatchObject({ rupees, per }),
  );

  it.each([
    "make it 2",
    "make it two",
    "make it 300 ml",
    "make it 40 minutes",
    "2 is fine",
    "40 minutes is fine",
    "dont make it 600",
    "change it to 500 mg road",
    "i can do 500 steps",
  ])("does not take %j as a limit", (text) => expect(statedLimit(text)).toBeNull());

  it("keeps what else a raised limit came with", () => {
    expect(raisedLimit("increase the limit to 1100 and add both")?.rest.trim()).toBe(
      "and add both",
    );
    expect(raisedLimit("dinner under 500")).toBeNull();
    expect(markLimits("yes, and a drink under 100")).toBe(`yes, and a drink  ${LIMIT_MARK} `);
    expect(markLimits("yes, and a drink")).toBe("yes, and a drink");
  });

  it("takes a search for every dish below a price as a price for each", () => {
    expect(statedLimit("show me everything under 200")).toEqual({ rupees: 200, per: "dish" });
    expect(statedLimit("under 700 for everything")).toEqual({ rupees: 700, per: "meal" });
  });

  it.each([
    ["a dessert under 150", 150],
    ["something spicy under ₹300 that arrives in 30 minutes", 300],
    ["dinner for 4 under Rs. 1,500", 1500],
    ["keep it below 400 rupees please", 400],
    ["biryani, max 250", 250],
    ["not more than 500", 500],
    ["my budget is 350", 350],
    ["lunch within 2k", 2000],
    ["bhai kuch teekha 300 ke andar, jaldi", 300],
    ["200 rupaye tak kuch meetha", 200],
    ["₹250 se kam mein", 250],
    ["३०० के अंदर", 300],
  ])("reads %j as %i", (text, limit) => expect(statedLimit(text)?.rupees).toBe(limit));

  it.each([
    "something in under 30 minutes",
    "within 45 min please",
    "thalis under 200 per person",
    "a starter under 200 and a main under 400",
    "a snack under 100 and a biryani",
    "max 2 dosas",
    "food for up to 50 people",
    "under 500 calories",
    "order 10 paneer biryanis",
    "make it two",
    // Per person, which we do not know how to hold.
    "500 per person",
    "under 500 a head",
    "budget is 300 per head",
    "200 each for 4 people",
    "4 log hain, 200 each",
    "for 3 of us, each under 250",
    "har bande ke liye 200 tak",
    "हर आदमी 200 के अंदर",
    // Not prices.
    "something 2 km within reach, ready within 30 minutes",
    "rated at most 5 stars",
    "keep it under 30 minutes",
    "add 2 each",
    "two dishes, 150 per dish and keep the total under 500",
  ])("finds no limit in %j", (text) => expect(statedLimit(text)).toBeNull());

  it.each([
    ["a dessert under 150", 150],
    ["something spicy under 300", 300],
    ["what is something nutritious under 400", 400],
    [
      "add one of each and then give me a chaat type thing to have as well which is also under 400",
      400,
    ],
    [
      "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
      300,
    ],
    ["300 ke andar kuch teekha", 300],
    ["koi meetha 150 tak", 150],
    ["कुछ तीखा ३०० के अंदर", 300],
    ["कुल्फी 100 के अंदर", 100],
    ["kulcha under 200", 200],
    ["a thali under 250", 250],
    ["something budget friendly under 200", 200],
    ["under 300 each", 300],
    ["two dosas under 150 each", 150],
    ["150 per dish", 150],
    ["200 a plate", 200],
    ["momos, ₹120 a plate max", 120],
    ["rs 90 apiece", 90],
    ["starters, each under 200", 200],
    ["for dinner, something under 300 each", 300],
    ["lunch, but under 200 per dish", 200],
    ["dinner, har dish 250 tak", 250],
    ["dinner for 4, 250 per item", 250],
    ["add 1 each, under 300", 300],
  ])("holds each dish to the limit in %j", (text, rupees) =>
    expect(statedLimit(text)).toEqual({ rupees, per: "dish" }),
  );

  it.each([
    ["a vegetarian dinner without dairy under 350", 350],
    ["dinner under 350", 350],
    ["lunch within 2k", 2000],
    ["breakfast below 120", 120],
    ["brunch for under 600", 600],
    ["a meal under 300", 300],
    ["keep the total under 500", 500],
    ["keep it under 500", 500],
    ["keep everything below 700", 700],
    ["under 500 in all", 500],
    ["not more than 800 altogether", 800],
    ["overall under 900 please", 900],
    ["my budget is 350", 350],
    ["I can spend up to 450", 450],
    ["keep the bill under 1000", 1000],
    ["my order should be under 400", 400],
    ["under 500 per order", 500],
    ["something for one person under 500", 500],
    ["for 4 people under 1,500", 1500],
    ["something for two under 600", 600],
    ["add one of each under 500 total", 500],
    ["add one of each, keep it under 500", 500],
    ["total 500 tak", 500],
    ["kul 400 ke andar", 400],
    ["sab mila ke 600 se kam", 600],
    ["kharcha 300 tak", 300],
    ["nashta 100 ke andar", 100],
    ["raat ka khana 500 tak", 500],
    ["2 logon ke liye 700 ke andar", 700],
    ["कुल ५०० के अंदर", 500],
    ["सब मिलाकर 600 तक", 600],
    ["रात का खाना 400 के अंदर", 400],
  ])("holds the whole meal to the limit in %j", (text, rupees) =>
    expect(statedLimit(text)).toEqual({ rupees, per: "meal" }),
  );
});
