export const DIETS = ["veg", "eggetarian", "jain", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export interface DietFacts {
  vegType: VegType;
  jainFriendly: boolean;
}

const DIET_ALIASES = new Map<string, Diet>([
  ["vegetarian", "veg"],
  ["eggitarian", "eggetarian"],
  ["egg", "eggetarian"],
  ["non-veg", "nonveg"],
  ["non_veg", "nonveg"],
  ["non veg", "nonveg"],
  ["non-vegetarian", "nonveg"],
]);

export function parseDiet(input: string): Diet | null {
  const key = input.trim().toLowerCase();
  return DIETS.find((diet) => diet === key) ?? DIET_ALIASES.get(key) ?? null;
}

export function dietAllows(diet: Diet, dish: DietFacts): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.vegType !== "nonveg";
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}
