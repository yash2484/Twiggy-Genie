import { describe, expect, it } from "vitest";
import { allergyInNote, coversNote } from "./allergy-note";

describe("a note about taste", () => {
  it.each([
    "allergic to mango",
    "allergic to peanuts, not tree nuts",
    "Allergic to peanuts, no dairy allergy",
    "lactose intolerant",
    "can't eat peanuts, gets hives",
    "cannot have dairy",
    "No dairy due to allergy",
    "no peanuts, allergic",
    "मूंगफली से एलर्जी",
  ])("is about an allergy when it says %j", (note) => expect(allergyInNote(note)).not.toBeNull());

  it.each([
    "likes very spicy food",
    "can't have it too spicy",
    "loves paneer",
    "no allergies, loves spice",
    "no known allergies",
    "Allergies: none",
    "doesn't have any allergies",
    "does not have allergies",
    "is not allergic to anything",
    "koi allergy nahi hai",
  ])("is not when it says %j", (note) => expect(allergyInNote(note)).toBeNull());

  const covered = (note: string, allergens: string[], unverifiableAllergens: string[] = []) =>
    coversNote({ allergens, unverifiableAllergens }, allergyInNote(note) ?? "");

  it("is covered only by the allergen it names", () => {
    expect(covered("user is allergic to peanuts", ["peanut"])).toBe(true);
    expect(covered("user is allergic to peanuts", ["dairy"])).toBe(false);
    expect(covered("allergic to peanuts and eggs", ["peanut"])).toBe(false);
    expect(covered("allergic to peanuts, no dairy allergy", ["peanut"])).toBe(true);
  });

  it("is covered by a food no label lists once the profile names it", () => {
    expect(covered("user is allergic to mango", [], ["mango"])).toBe(true);
    expect(covered("user is allergic to mango", [], ["kiwi", "🥜"])).toBe(false);
    expect(covered("user is allergic to mango", ["peanut"], [])).toBe(false);
  });
});
