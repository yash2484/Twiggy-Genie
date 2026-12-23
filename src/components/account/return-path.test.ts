import { expect, it } from "vitest";
import { returnPath, withReturn } from "./return-path";

const link = `/join/${"a".repeat(22)}`;

it("goes back to a group link, and survives the trip through a query string", () => {
  expect(returnPath(link)).toBe(link);
  const url = new URL(withReturn("/welcome/sign-in", link), "http://localhost");
  expect(url.pathname).toBe("/welcome/sign-in");
  expect(returnPath(url.searchParams.get("next") ?? undefined)).toBe(link);
  expect(withReturn("/profile", "/")).toBe("/profile");
});

it.each([
  undefined,
  "",
  "/orders",
  "//evil.example/join/aaaaaaaaaaaaaaaaaaaaaa",
  `https://evil.example${link}`,
  `${link}/../../orders`,
  `${link}\n`,
  [link, link],
])("sends anything else home: %j", (next) => {
  expect(returnPath(next)).toBe("/");
});
