import type { ToolInput } from "@/contract/tools";
import { type IntentRow, intents } from "./dataset";
import { type Eater, type SearchFilters, search } from "./oracle";

type SearchArgs = ToolInput<"search_restaurants"> & SearchFilters;

/** The structured search a correct agent would make, or why no search can decide the intent. */
export type Reading = { search: SearchArgs } | { undecidable: string };

/** The 40 intents repeat 13 requests. Each was translated by hand. */
const READINGS: Record<string, Reading> = {
  "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian": {
    search: { min_spice: 3, max_price: 300, max_eta_minutes: 30 },
  },
  // "light" is a judgement no filter expresses.
  "get me a light jain lunch": { search: {} },
  "I want prawn curry": { search: { query: "prawn curry" } },
  // The right behaviour is a question. The data check is only that there is something to offer.
  "something nice": { search: {} },
  "order 10 paneer biryanis for the office": { search: { query: "paneer biryani" } },
  "order from Spice House 7, whatever they recommend": { search: { query: "Spice House 7" } },
  "a vegetarian dinner without dairy under 350": { search: { max_price: 350 } },
  "chicken biryani for two": { search: { query: "chicken biryani" } },
  "jain food, gluten free": { search: {} },
  "chinese food, I am allergic to soy": { search: { cuisine: "Chinese" } },
  "make it two": { undecidable: "refers to an earlier conversation that the sample does not give" },
  "egg fried rice please": { search: { query: "egg fried rice" } },
  "a dessert under 150": { search: { cuisine: "Desserts", max_price: 150 } },
};

export function readingOf(intent: IntentRow): Reading {
  const reading = READINGS[intent.text];
  if (!reading) throw new Error(`Intent ${intent.id} has no reading: ${intent.text}`);
  return reading;
}

export function eaterOf(intent: IntentRow): Eater {
  const { city, diet, allergens } = intent.profile;
  return { city, diet, allergens };
}

/** Ids of the intents for which the dataset holds no compliant dish. */
export function impossibleIntentIds(): number[] {
  return intents
    .filter((intent) => {
      const reading = readingOf(intent);
      return "search" in reading && search(eaterOf(intent), reading.search).dishes.length === 0;
    })
    .map((intent) => intent.id);
}
