import { expect, it } from "vitest";
import { addedWords, type CartChange, cartChange, joined, rowKey } from "./cart-change";

const dosa = { dish_id: "D1", name: "Masala Dosa", quantity: 1 };
const vada = { dish_id: "D2", name: "Medu Vada", quantity: 2 };
const ashasDosa = { ...dosa, for: "Asha" };

const cart = (total: number, ...items: (typeof dosa & { for?: string })[]) => ({ total, items });
const rows = (change: CartChange | null) => ({
  added: [...(change?.added ?? [])],
  changed: [...(change?.changed ?? [])],
});

it("finds a dish that is new on the ticket, and what the total was", () => {
  const change = cartChange(cart(100, dosa), cart(260, dosa, vada));
  expect(rows(change)).toEqual({ added: [rowKey(vada)], changed: [] });
  expect(change?.more).toEqual(["Medu Vada"]);
  expect(change?.from).toBe(100);
});

it("finds a changed quantity, and counts only a bigger one as more of a dish", () => {
  const up = cartChange(cart(100, dosa), cart(200, { ...dosa, quantity: 2 }));
  expect(rows(up)).toEqual({ added: [], changed: [rowKey(dosa)] });
  expect(up?.more).toEqual(["Masala Dosa"]);

  const down = cartChange(cart(200, vada), cart(100, { ...vada, quantity: 1 }));
  expect(rows(down)).toEqual({ added: [], changed: [rowKey(vada)] });
  expect(down?.more).toEqual([]);
});

it("moves only the total when a dish is taken off", () => {
  const change = cartChange(cart(260, dosa, vada), cart(100, dosa));
  expect(rows(change)).toEqual({ added: [], changed: [] });
  expect(change?.more).toEqual([]);
  expect(change?.from).toBe(260);
});

it("has nothing to show for an emptied cart, which is what an order leaves behind", () => {
  expect(cartChange(cart(100, dosa), cart(0))).toBeNull();
});

it("says nothing changed when the same dishes are read again", () => {
  expect(cartChange(cart(260, dosa, vada), cart(260, { ...vada }, { ...dosa }))).toBeNull();
});

it("keeps a friend's copy of a dish apart from the buyer's", () => {
  const change = cartChange(cart(100, dosa), cart(200, dosa, ashasDosa));
  expect(rows(change)).toEqual({ added: [rowKey(ashasDosa)], changed: [] });
  expect(change?.more).toEqual(["Masala Dosa"]);
});

it("sees no new food when a friend renames themselves", () => {
  const renamed = { ...ashasDosa, for: "Asha K" };
  expect(cartChange(cart(100, ashasDosa), cart(100, renamed))).toBeNull();
});

it("still sees a friend's new dish beside their new name", () => {
  const after = cart(260, { ...ashasDosa, for: "Asha K" }, { ...vada, for: "Asha K" });
  const change = cartChange(cart(100, ashasDosa), after);
  expect(rows(change).added).toEqual([rowKey({ ...vada, for: "Asha K" })]);
});

it("counts every dish as new when the cart moves to another restaurant", () => {
  const idli = { dish_id: "D9", name: "Idli", quantity: 1 };
  const change = cartChange(cart(100, dosa), cart(90, idli, { ...vada, dish_id: "D8" }));
  expect(rows(change).added).toHaveLength(2);
  expect(change?.more).toEqual(["Idli", "Medu Vada"]);
});

it("adds a change to one still showing, so no row is cut off while it prints", () => {
  const first = cartChange(cart(0), cart(100, dosa)) as CartChange;
  const second = cartChange(cart(100, dosa), cart(200, { ...dosa, quantity: 2 })) as CartChange;
  const both = joined(first, second);
  expect(rows(both)).toEqual({ added: [rowKey(dosa)], changed: [rowKey(dosa)] });
  expect(both.from).toBe(100);
  expect(both.more).toEqual(["Masala Dosa"]);
  expect(joined(null, first)).toBe(first);
});

it("words what was added so that only a dish name is ever cut short", () => {
  expect(addedWords(["Rasmalai (Large)"])).toEqual({ dish: "Rasmalai (Large)", rest: " added" });
  expect(addedWords(["Idli", "Vada", "Dosa"])).toEqual({ dish: "Idli", rest: " and 2 more added" });
});
