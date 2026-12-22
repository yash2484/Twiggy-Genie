import { describe, expect, it } from "vitest";
import { readReply } from "./consent";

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
    "yes…",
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
    "is it spicy",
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
  ])("takes %j as a no", (text) => expect(readReply(text)).toBe("no"));

  it("treats a no with a new request as a change", () => {
    expect(readReply("no, make it less spicy")).toBe("other");
    expect(readReply("cancel the dosa")).toBe("other");
  });
});
