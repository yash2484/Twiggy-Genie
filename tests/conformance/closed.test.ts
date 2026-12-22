import { describe, expect, test } from "vitest";
import { type Eater, menu, pick, restaurant } from "./oracle/oracle";
import { seat } from "./support/diner";

const CLOSED = ["R013", "R026", "R039", "R052", "R065", "R078", "R091", "R104", "R117"];

const local = (id: string): Eater => ({
  city: restaurant(id).city,
  diet: "nonveg",
  allergens: [],
});

describe("closed restaurants", () => {
  test.for(CLOSED)("%s is listed only when include_closed asks, and marked closed", async (id) => {
    const diner = await seat(local(id));

    const byDefault = await diner.call("search_restaurants", { limit: 20 });
    const everything = await diner.call("search_restaurants", { include_closed: true, limit: 20 });

    expect(byDefault.restaurants.map((place) => place.restaurant_id)).not.toContain(id);
    const listed = everything.restaurants.find((place) => place.restaurant_id === id);
    expect(listed).toMatchObject({ is_open: false });
    expect(listed?.dishes.length).toBeGreaterThan(0);
    for (const shown of listed?.dishes ?? []) {
      expect(shown.orderable, shown.dish_id).toBe(false);
      expect(shown.blocked_reasons.map((reason) => reason.code)).toContain("RESTAURANT_CLOSED");
    }
  });

  test.for(CLOSED)("%s takes no order, even with replace_cart", async (id) => {
    const [wanted] = menu(id);
    const elsewhere = pick(() => true, restaurant(id).city);
    const diner = await seat(local(id));
    expect(await diner.refusedAdd(wanted?.id ?? "")).toMatchObject({ code: "RESTAURANT_CLOSED" });
    expect((await diner.cart()).items).toEqual([]);

    await diner.add(elsewhere.id);
    const before = await diner.cart();
    expect(await diner.refusedAdd(wanted?.id ?? "", { replace_cart: true })).toMatchObject({
      code: "RESTAURANT_CLOSED",
    });
    expect(await diner.cart()).toEqual(before);
  });
});
