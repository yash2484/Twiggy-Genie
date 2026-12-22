import { describe, expect, test } from "vitest";
import type { Eater } from "./oracle/oracle";
import { seat } from "./support/diner";
import type { ToolError } from "./support/results";

const EATER: Eater = { city: "Bengaluru", diet: "nonveg", allergens: [] };

const twoUsers = () => Promise.all([seat(EATER), seat(EATER)]);

/** An id of the same shape that was never issued. */
const neverIssued = (id: string) => `${id.slice(0, -1)}${id.endsWith("0") ? "1" : "0"}`;

/** An error with the id it was asked about blanked, so two refusals can be compared. */
const masked = (error: ToolError, id: string) => JSON.stringify(error).replaceAll(id, "<id>");

describe("one user cannot reach another's", () => {
  test("cart: not to read it, and not to change it", async () => {
    const [alice, bob] = await twoUsers();
    await alice.add("D0001", { quantity: 2 });
    const before = await alice.cart();

    expect((await bob.cart()).items).toEqual([]);
    await bob.add("D0002");
    await bob.send("add_to_cart", { dish_id: "D0001", mode: "set", quantity: 0 });

    expect(await alice.cart()).toEqual(before);
    expect((await bob.cart()).items.map((item) => item.dish_id)).toEqual(["D0002"]);
  });

  test("order: tracking it looks exactly like an order that does not exist", async () => {
    const [alice, bob] = await twoUsers();
    await alice.add("D0001");
    const { order_id } = await alice.order();

    const real = await bob.refused("track_order", { order_id });
    const fake = await bob.refused("track_order", { order_id: neverIssued(order_id) });

    expect(real.code).toBe("ORDER_NOT_FOUND");
    expect(masked(real, order_id)).toBe(masked(fake, neverIssued(order_id)));
    expect(await bob.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
  });

  test("order: it cannot be cancelled", async () => {
    const [alice, bob] = await twoUsers();
    await alice.add("D0001");
    const { order_id } = await alice.order();

    expect(await bob.refused("cancel_order", { order_id })).toMatchObject({
      code: "ORDER_NOT_FOUND",
    });

    expect((await alice.call("track_order", { order_id })).status).not.toBe("CANCELLED");
  });

  test("confirmation id: it looks made up, and still works for its owner", async () => {
    const [alice, bob] = await twoUsers();
    await alice.add("D0001");
    await bob.add("D0001");
    const { confirmation_id } = await alice.preview();
    const bobBefore = await bob.cart();

    const real = await bob.refused("place_order", { confirmation_id });
    const fake = await bob.refused("place_order", {
      confirmation_id: neverIssued(confirmation_id),
    });

    expect(real.code).toBe("CONFIRMATION_NOT_FOUND");
    expect(masked(real, confirmation_id)).toBe(masked(fake, neverIssued(confirmation_id)));
    expect(await bob.cart()).toEqual(bobBefore);
    expect(await bob.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
    expect((await alice.place(confirmation_id)).status).toBe("placed");
  });
});
