import { describe, expect, it, vi } from "vitest";
import { order, quote } from "@/app/dev/gallery/fixtures";
import { ApiError } from "./api";
import { placeOrder } from "./place-order";

const placed = order("PLACED");
const ok = { status: "placed" as const, order: placed, next_confirmation: null, message: "" };
const lost = new ApiError(0, "OFFLINE", "offline");

describe("placeOrder", () => {
  it("retries with the same id when the first answer is lost", async () => {
    const place = vi.fn().mockRejectedValueOnce(lost).mockResolvedValueOnce(ok);
    const result = await placeOrder("cnf_1", { place, order: vi.fn() });
    expect(result).toEqual({ kind: "placed", order: placed });
    expect(place.mock.calls).toEqual([["cnf_1"], ["cnf_1"]]);
  });

  it("finds the order the lost request already created", async () => {
    const used = new ApiError(409, "CONFIRMATION_USED", "used", { order_id: placed.order_id });
    const place = vi.fn().mockRejectedValueOnce(lost).mockRejectedValueOnce(used);
    const load = vi.fn().mockResolvedValue(placed);
    expect(await placeOrder("cnf_1", { place, order: load })).toEqual({
      kind: "placed",
      order: placed,
    });
    expect(load).toHaveBeenCalledWith(placed.order_id);
  });

  it("does not claim success or failure when both answers are lost", async () => {
    const place = vi.fn().mockRejectedValue(lost);
    expect(await placeOrder("cnf_1", { place, order: vi.fn() })).toEqual({ kind: "unknown" });
    expect(place).toHaveBeenCalledTimes(2);
  });

  it("does not call it a failure when the placed order cannot be loaded", async () => {
    const used = new ApiError(409, "CONFIRMATION_USED", "used", { order_id: placed.order_id });
    const place = vi.fn().mockRejectedValueOnce(lost).mockRejectedValueOnce(used);
    const load = vi.fn().mockRejectedValue(lost);
    expect(await placeOrder("cnf_1", { place, order: load })).toEqual({ kind: "unknown" });
  });

  it("never retries a refusal", async () => {
    const stale = new ApiError(409, "CONFIRMATION_STALE", "The cart changed.");
    const place = vi.fn().mockRejectedValue(stale);
    expect(await placeOrder("cnf_1", { place, order: vi.fn() })).toEqual({
      kind: "refused",
      code: "CONFIRMATION_STALE",
      message: "The cart changed.",
    });
    expect(place).toHaveBeenCalledTimes(1);
  });

  it("speaks to a person when the first of two yeses got lost", async () => {
    const used = new ApiError(409, "CONFIRMATION_USED", "Confirm with the second id.", {
      order_id: null,
    });
    const place = vi.fn().mockRejectedValueOnce(lost).mockRejectedValueOnce(used);
    const result = await placeOrder("cnf_1", { place, order: vi.fn() });
    expect(result).toMatchObject({ kind: "refused", code: "CONFIRMATION_USED" });
    expect(result).toHaveProperty("message", expect.stringContaining("Nothing was ordered"));
    expect(result).not.toHaveProperty("message", expect.stringContaining("id"));
  });

  it("asks for the second yes instead of sending it", async () => {
    const second = quote(6, 2);
    const place = vi.fn().mockResolvedValue({
      status: "reconfirmation_required",
      order: null,
      next_confirmation: second,
      message: "",
    });
    expect(await placeOrder("cnf_1", { place, order: vi.fn() })).toEqual({
      kind: "second_yes",
      quote: second,
    });
    expect(place).toHaveBeenCalledTimes(1);
  });
});
