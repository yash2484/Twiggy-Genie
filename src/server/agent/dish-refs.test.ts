import { describe, expect, it } from "vitest";
import { DishRefs } from "./dish-refs";

const known = new Map([
  ["D0001", { name: "Paneer Biryani", price: 272 }],
  ["D0002", { name: "Dal Makhani", price: 190 }],
]);

/** Feeds the text one character at a time, the worst way a stream can split it. */
function stream(text: string): { shown: string; mentioned: string[] } {
  const refs = new DishRefs(known);
  const shown = [...text].map((char) => refs.push(char)).join("") + refs.end();
  return { shown, mentioned: [...refs.mentioned] };
}

describe("DishRefs", () => {
  it("writes the real name and price in place of an id", () => {
    expect(stream("Try [D0001] or [D0002]. Both are quick.")).toEqual({
      shown: "Try Paneer Biryani at ₹272 or Dal Makhani at ₹190. Both are quick.",
      mentioned: ["D0001", "D0002"],
    });
  });

  it("drops an id no tool returned", () => {
    expect(stream("Try [D9999] now")).toEqual({ shown: "Try  now", mentioned: [] });
  });

  it("does not repeat a name the model also wrote", () => {
    expect(stream("Added [D0001] Paneer Biryani for you").shown).toBe(
      "Added Paneer Biryani at ₹272 for you",
    );
  });

  it("handles an id at the very end, and other brackets", () => {
    expect(stream("Added [D0002]").shown).toBe("Added Dal Makhani at ₹190");
    expect(stream("Spice [mild] is fine").shown).toBe("Spice [mild] is fine");
    expect(stream("Cut off [D00").shown).toBe("Cut off ");
  });

  it("gives the same answer however the text is chunked", () => {
    const refs = new DishRefs(known);
    const text = "Try [D0001] or [D0002].";
    expect(refs.push(text) + refs.end()).toBe(stream(text).shown);
  });
});
