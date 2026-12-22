import { expect, it } from "vitest";
import { byPerson, ownTotal, portionsFor } from "./by-person";

const lines = [
  { dish_id: "D1", line_total: 100, for: "Asha" },
  { dish_id: "D1", line_total: 100 },
  { dish_id: "D2", line_total: 250, for: "Ravi" },
  { dish_id: "D3", line_total: 60, for: "Asha" },
];

it("puts the buyer first and keeps two people's copies of one dish apart", () => {
  expect(byPerson(lines).map(({ friend, lines }) => [friend, lines.map((l) => l.dish_id)])).toEqual(
    [
      ["", ["D1"]],
      ["Asha", ["D1", "D3"]],
      ["Ravi", ["D2"]],
    ],
  );
});

it("leaves out the buyer when only friends have picked", () => {
  expect(byPerson(lines.slice(2, 3)).map(({ friend }) => friend)).toEqual(["Ravi"]);
  expect(byPerson([])).toEqual([]);
});

it("counts a friend's portions, and none for someone who has not picked", () => {
  const cart = [{ quantity: 3 }, { quantity: 2, for: "Asha" }, { quantity: 1, for: "Asha" }];
  expect(portionsFor("Asha", cart)).toBe(3);
  expect(portionsFor("Ravi", cart)).toBe(0);
});

it("counts only the buyer's own dishes against their limit", () => {
  expect(ownTotal(lines)).toBe(100);
});
