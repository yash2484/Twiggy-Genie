import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WorkedExample } from "@/contract/worked-example";
import type { Allergen } from "@/domain/allergens";
import { CITIES, CITY_CENTRES, type City } from "@/domain/cities";
import { DIETS, type Diet, dietAllows } from "@/domain/diet";
import { etaMinutes, travelMinutes } from "@/domain/eta";
import { openingFor } from "@/server/agent/greeting";
import { workedExample } from "@/server/agent/worked-example";
import { dishes, orders, restaurants } from "@/server/db/schema";
import { requireProfile } from "@/server/identity/profiles";
import { type Customer, newCustomer, seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";

const { db, pool } = createTestDb();
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

/** Morning, lunch, evening, dinner and late, in India. */
const TIMES = [8, 13, 17, 20, 1].map((hour) => new Date(Date.UTC(2026, 11, 22, hour - 5, -30)));

const AVOIDED: Allergen[][] = [[], ["peanut"], ["dairy", "gluten"], ["fish", "shellfish"]];

async function exampleAt(now: Date, user: Customer) {
  const profile = await requireProfile(db, user.userId);
  const { example } = openingFor(now, profile, [], null);
  return { question: example.question, worked: await workedExample(user.ctx, example, profile) };
}

const readCatalogue = () =>
  db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId));
type Entry = Awaited<ReturnType<typeof readCatalogue>>[number];

const priceOf = ({ dish }: Entry) => dish.pricePaise / 100;
const etaOf = ({ dish, restaurant }: Entry) =>
  etaMinutes([dish.prepMinutes], travelMinutes(restaurant, CITY_CENTRES[restaurant.city]));

/** What a question promises, read from its words and not from the search made for it. */
const PROMISES: [RegExp, (entry: Entry, amount: number) => boolean][] = [
  [/up to ₹(\d+)/, (entry, amount) => priceOf(entry) <= amount],
  [/mild/, ({ dish }) => dish.spiceLevel <= 1],
  [/spicy/, ({ dish }) => dish.spiceLevel >= 3],
  [/from somewhere well rated/, ({ restaurant }) => restaurant.rating >= 4],
  [/that gets here fast$|in 30 minutes$/, (entry) => etaOf(entry) <= 30],
  // Checked against every other dish below.
  [/gets here fastest/, () => true],
];

function promisesOf(question: string): (entry: Entry) => boolean {
  let rest = question;
  const kept = PROMISES.flatMap(([words, keeps]) => {
    const said = words.exec(question);
    if (!said) return [];
    rest = rest.replace(said[0], "");
    return [(entry: Entry) => keeps(entry, Number(said[1]))];
  });
  // Any other word would be a promise that nothing here checks.
  expect(rest.replace(/[\s,]/g, "")).toMatch(/^(Something|Anything|Whatever)$/);
  return (entry) => kept.every((keeps) => keeps(entry));
}

function fits({ dish, restaurant }: Entry, city: City, diet: Diet, avoided: Allergen[]): boolean {
  const present = [...dish.allergens, ...dish.inferredAllergens];
  return (
    restaurant.city === city &&
    restaurant.isOpen &&
    dietAllows(diet, dish) &&
    !avoided.some((allergen) => present.includes(allergen))
  );
}

const countIn = (line = "") => Number(/\d+/.exec(line)?.[0]);

function expectHonest(worked: WorkedExample | null, question: string, all: Entry[], ok: Entry[]) {
  if (ok.length === 0) return expect(worked).toBeNull();
  expect(worked).toMatchObject({ question });
  const checks = worked?.checks ?? [];
  expect(checks.length).toBeLessThanOrEqual(4);
  expect(countIn(checks.at(-1))).toBe(ok.length);
  // Nothing goes unmentioned: what was left out and what was found make up the whole city.
  expect(checks.reduce((sum, line) => sum + countIn(line), 0)).toBe(all.length);

  const chosen = ok.find(({ dish }) => dish.id === worked?.item.dish_id);
  if (!chosen) throw new Error(`${worked?.item.name} does not keep "${question}"`);
  expect(worked).toMatchObject({
    restaurant: chosen.restaurant.name,
    minutes: etaOf(chosen),
    item: { name: chosen.dish.name, quantity: 1, line_total: priceOf(chosen) },
  });
  if (question.includes("fastest")) expect(etaOf(chosen)).toBe(Math.min(...ok.map(etaOf)));
}

describe("the worked example on the start screen", () => {
  it.each(CITIES)("keeps the rules and its own words for everyone in %s", async (city) => {
    const all = (await readCatalogue()).filter(({ restaurant }) => restaurant.city === city);
    let shown = 0;
    for (const diet of DIETS) {
      for (const avoided of AVOIDED) {
        const user = await newCustomer(db, { city, diet, allergens: avoided });
        const mine = all.filter((entry) => fits(entry, city, diet, avoided));
        const examples = await Promise.all(TIMES.map((now) => exampleAt(now, user)));
        for (const { question, worked } of examples) {
          expectHonest(worked, question, all, mine.filter(promisesOf(question)));
          if (worked) shown += 1;
        }
      }
    }
    // "No example" is honest, but as the usual answer it would leave the start screen bare.
    expect(shown / (DIETS.length * AVOIDED.length * TIMES.length)).toBeGreaterThan(0.9);
  });

  it("stays within the visitor's own limit and passes on what it cannot check", async () => {
    const user = await newCustomer(db, { diet: "veg", allergens: ["kiwi"], budget: 120 });
    for (const now of TIMES) {
      const { worked } = await exampleAt(now, user);
      expect(worked?.item.line_total).toBeLessThanOrEqual(120);
      expect(worked?.warnings[0]).toContain("kiwi");
    }
  });

  it("leaves the ticket, its quote and the orders as they were", async () => {
    const user = await newCustomer(db, { diet: "veg", allergens: ["peanut"] });
    const found = await user.call("search_restaurants", { max_price: 300 });
    const dish_id = found.restaurants[0]?.dishes[0]?.dish_id ?? "";
    await user.call("add_to_cart", { dish_id });
    const quote = await user.call("preview_order", {});
    const before = await user.call("view_cart", {});

    for (const now of TIMES) expect((await exampleAt(now, user)).worked).not.toBeNull();

    expect(await user.call("view_cart", {})).toEqual(before);
    expect(await db.select().from(orders).where(eq(orders.userId, user.userId))).toEqual([]);
    // Any change to the cart would have made this quote useless.
    const { confirmation_id } = quote;
    expect((await user.call("place_order", { confirmation_id })).order).not.toBeNull();
  });

  it("shows nothing when the search fails", async () => {
    const nobody = { db, userId: "nobody", now: () => new Date() };
    const example = { question: "Something", search: {} };
    expect(await workedExample(nobody, example, { budgetPaise: null })).toBeNull();
  });
});
