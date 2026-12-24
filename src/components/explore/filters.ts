import type { SearchFilters } from "@/client/api";

/** The Explore page keeps its filters in the URL, so a search can be shared, reloaded and undone. */
export interface ExploreFilters {
  q: string;
  cuisine: string;
  price: string;
  time: string;
  spice: string;
  sort: string;
}

export const CUISINES = [
  "North Indian",
  "South Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Seafood",
  "Healthy",
  "Desserts",
] as const;

/** Value in the URL, then what the page calls it. An empty value is no filter. */
export type Options = readonly (readonly [string, string])[];

export const CUISINE_OPTIONS: Options = [
  ["", "All food"],
  ...CUISINES.map((cuisine) => [cuisine, cuisine] as const),
];

export const PRICE_OPTIONS = [
  ["", "Any price"],
  ["150", "Up to ₹150"],
  ["300", "Up to ₹300"],
  ["500", "Up to ₹500"],
] as const;

export const TIME_OPTIONS = [
  ["", "Any time"],
  ["30", "Within 30 min"],
  ["45", "Within 45 min"],
] as const;

export const SPICE_OPTIONS = [
  ["", "Any spice"],
  ["mild", "Mild"],
  ["spicy", "Spicy"],
] as const;

export const SORT_OPTIONS = [
  ["", "Best match"],
  ["eta", "Fastest"],
  ["price", "Lowest price"],
  ["rating", "Top rated"],
] as const;

export function readFilters(params: URLSearchParams): ExploreFilters {
  const get = (key: string) => params.get(key) ?? "";
  return {
    q: get("q"),
    cuisine: get("cuisine"),
    price: get("price"),
    time: get("time"),
    spice: get("spice"),
    sort: get("sort"),
  };
}

export function writeFilters(filters: ExploreFilters): string {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ""));
  return params.toString();
}

/** How many of these filters differ from their cleared value. */
export function howManySet(filters: ExploreFilters, cleared: Partial<ExploreFilters>): number {
  return Object.entries(cleared).filter(
    ([key, value]) => filters[key as keyof ExploreFilters] !== value,
  ).length;
}

const positive = (value: string) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
};

/** URL values are user input: anything unrecognised is ignored rather than sent on. */
export function toSearch(filters: ExploreFilters): SearchFilters {
  const sort = SORT_OPTIONS.find(([value]) => value !== "" && value === filters.sort)?.[0];
  return {
    query: filters.q.trim() || undefined,
    cuisine: CUISINES.find((cuisine) => cuisine === filters.cuisine),
    max_price: positive(filters.price),
    max_eta_minutes: positive(filters.time),
    min_spice: filters.spice === "spicy" ? 3 : undefined,
    max_spice: filters.spice === "mild" ? 1 : undefined,
    sort: sort as SearchFilters["sort"],
    limit: 20,
  };
}
