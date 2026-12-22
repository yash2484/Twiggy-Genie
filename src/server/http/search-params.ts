const NUMBERS = ["max_price", "min_rating", "max_eta_minutes", "min_spice", "max_spice", "limit"];
const FLAGS = ["veg_only", "jain_only", "include_closed"];
const WORDS = ["query", "cuisine", "sort"];
const LISTS = ["exclude_allergens"];

const FLAG_VALUES = new Map([
  ["true", true],
  ["false", false],
]);

/**
 * Turns a query string into search input. Text that is not a number or a flag is passed on as it
 * is, so the contract's schema rejects it and names the field. Empty values count as absent.
 */
export function searchInput(params: URLSearchParams): Record<string, unknown> {
  const given = (names: string[]) =>
    names.flatMap((name) => {
      const value = params.get(name)?.trim();
      return value ? [[name, value] as const] : [];
    });
  const list = (name: string) =>
    params
      .getAll(name)
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean);

  return Object.fromEntries([
    ...given(WORDS),
    ...given(NUMBERS).map(([name, value]) => [name, Number.isNaN(+value) ? value : +value]),
    ...given(FLAGS).map(([name, value]) => [name, FLAG_VALUES.get(value) ?? value]),
    ...LISTS.map((name) => [name, list(name)]),
  ]);
}
