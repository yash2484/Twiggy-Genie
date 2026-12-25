import { afterEach, describe, expect, it, vi } from "vitest";
import { openingFor } from "./greeting";
import { weatherIn } from "./weather";

function answerWith(respond: () => Promise<Response> | Response) {
  const fetched = vi.fn((_url: URL, _init?: RequestInit) => Promise.resolve(respond()));
  vi.stubGlobal("fetch", fetched);
  return fetched;
}
const current = (apparent_temperature: number, weather_code: number) => () =>
  Response.json({ current: { apparent_temperature, weather_code } });

afterEach(() => vi.unstubAllGlobals());

describe("weather", () => {
  it.each([
    ["drizzle", 29, 53, "rain"],
    ["a thunderstorm on a hot day", 38, 95, "rain"],
    ["a hot clear day", 36, 0, "hot"],
    ["a cold clear morning", 12, 1, "cold"],
    ["an ordinary day", 27, 3, null],
  ] as const)("reads %s", async (_, feelsLike, code, expected) => {
    answerWith(current(feelsLike, code));
    expect(await weatherIn("Delhi")).toBe(expected);
  });

  it("sends the city centre and nothing about the user", async () => {
    const fetched = answerWith(current(27, 0));
    await weatherIn("Mumbai");
    const url = fetched.mock.calls[0]?.[0];
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      latitude: "19.076",
      longitude: "72.8777",
      current: "apparent_temperature,weather_code",
    });
  });

  it.each([
    ["is down", () => Promise.reject(new Error("no network"))],
    ["answers with an error", () => new Response("busy", { status: 503 })],
    ["changes its format", () => Response.json({ now: "sunny" })],
  ])("says nothing when the weather service %s", async (_, respond) => {
    answerWith(respond);
    expect(await weatherIn("Pune")).toBeNull();
  });
});

describe("opening", () => {
  const evening = new Date("2026-12-22T12:00:00Z");
  const profile = { diet: "veg", budgetPaise: null, city: "Mumbai" } as const;

  it("puts a weather idea first when there is weather to speak of", () => {
    const rainy = openingFor(evening, profile, [], "rain");
    expect(rainy.greeting).toContain("raining in Mumbai");
    expect(rainy.starters[0]).toMatch(/rain/);
  });

  it("falls back to the time of day", () => {
    expect(openingFor(evening, profile, [], null).greeting).toBe("Evening. Something to snack on?");
  });

  it("does not offer the worked example a second time", () => {
    for (let hour = 0; hour < 24; hour++) {
      const at = new Date(Date.UTC(2026, 11, 22, hour));
      const { example, starters } = openingFor(at, profile, [], "rain");
      expect(starters).not.toContain(example.question);
    }
  });
});
