import { expect, it } from "vitest";
import { sameDishes } from "./same-dishes";

const dosa = { dish_id: "D1", quantity: 1, for: "Asha" };
const idli = { dish_id: "D2", quantity: 2 };

it("ignores order and names, because neither changes the food", () => {
  expect(sameDishes([dosa, idli], [idli, { ...dosa, for: "Asha K" }])).toBe(true);
});

it("notices another quantity, another dish, and the same dish for one more person", () => {
  expect(sameDishes([idli], [{ ...idli, quantity: 3 }])).toBe(false);
  expect(sameDishes([idli], [dosa])).toBe(false);
  expect(sameDishes([dosa], [dosa, { ...dosa, for: "Ravi" }])).toBe(false);
});
