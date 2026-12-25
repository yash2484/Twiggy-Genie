import { expect, it } from "vitest";
import { countAt } from "./count";

it("starts at the old amount and ends at the new one", () => {
  expect(countAt(100, 915, 0)).toBe(100);
  expect(countAt(100, 915, 1)).toBe(915);
  // A frame can be stamped before the count began, or long after it was due to end.
  expect(countAt(100, 915, -0.1)).toBe(100);
  expect(countAt(100, 915, 4)).toBe(915);
});

it("eases out, covering most of the way early", () => {
  expect(countAt(0, 800, 0.5)).toBe(700);
  expect(countAt(800, 0, 0.5)).toBe(100);
});

it("stays in whole rupees between whole amounts, and in paise otherwise", () => {
  for (let t = 0; t <= 1; t += 0.05) {
    expect(Number.isInteger(countAt(229, 572, t))).toBe(true);
    const paise = countAt(229, 571.5, t) * 100;
    expect(Math.abs(paise - Math.round(paise))).toBeLessThan(1e-6);
  }
});
