import { describe, expect, it } from "vitest";
import { statedLimit } from "./stated-limit";

describe("statedLimit", () => {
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
    "two dosas under 150 each",
    "thalis under 200 per person",
    "a starter under 200 and a main under 400",
    "a snack under 100 and a biryani",
    "max 2 dosas",
    "food for up to 50 people",
    "under 500 calories",
    "order 10 paneer biryanis",
    "make it two",
  ])("finds no limit for the meal in %j", (text) => expect(statedLimit(text)).toBeNull());
});
