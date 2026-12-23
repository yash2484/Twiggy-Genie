"use client";

import { ALLERGENS, type Allergen } from "@/domain/allergens";
import { DIETS, type Diet } from "@/domain/diet";
import { allergenWord } from "../food/format";
import { Field } from "../ui/field";

const DIET_CHOICES: Record<Diet, { title: string; detail: string }> = {
  veg: { title: "Vegetarian", detail: "No meat, fish or egg" },
  eggetarian: { title: "Vegetarian and egg", detail: "Egg is fine, meat and fish are not" },
  jain: { title: "Jain", detail: "Only dishes the restaurant marks Jain-friendly" },
  nonveg: { title: "I eat everything", detail: "No diet filter" },
};

export interface FoodRules {
  /** Null until they choose. There is no safe default. */
  diet: Diet | null;
  allergens: Allergen[];
  /** Allergies no restaurant labels, as typed, separated by commas. */
  other: string;
}

export const NO_RULES: FoodRules = { diet: null, allergens: [], other: "" };

/** Both kinds of allergy as the API takes them. It works out which ones it can enforce. */
export function allAllergens({ allergens, other }: FoodRules): string[] {
  return [...allergens, ...other.split(",").map((word) => word.trim())].filter(Boolean);
}

export function FoodRulesFields({
  value,
  onChange,
}: {
  value: FoodRules;
  onChange: (next: FoodRules) => void;
}) {
  return (
    <>
      <fieldset>
        <legend className="font-semibold text-xl">What do you eat?</legend>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {DIETS.map((diet) => (
            <label
              key={diet}
              className="flex cursor-pointer items-start gap-3 rounded-control border border-line-strong bg-surface px-3.5 py-3 transition-colors hover:border-leaf-700 has-checked:border-leaf-800 has-checked:bg-leaf-50 has-focus-visible:outline-2 has-focus-visible:outline-leaf-700 has-focus-visible:outline-offset-2"
            >
              <input
                type="radio"
                name="diet"
                value={diet}
                checked={value.diet === diet}
                onChange={() => onChange({ ...value, diet })}
                className="mt-1 size-4 accent-leaf-800 outline-none"
              />
              <span>
                <span className="block font-semibold leading-snug">{DIET_CHOICES[diet].title}</span>
                <span className="block text-ink-soft text-sm leading-snug">
                  {DIET_CHOICES[diet].detail}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold text-xl">Any allergies?</legend>
        <p className="mt-1 text-ink-soft">
          Dishes that list these can never be added, by you, Genie or another assistant.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {ALLERGENS.map((allergen) => (
            <label
              key={allergen}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface px-4 font-medium transition-colors first-letter:uppercase hover:border-leaf-700 has-checked:border-leaf-800 has-checked:bg-leaf-50 has-focus-visible:outline-2 has-focus-visible:outline-leaf-700 has-focus-visible:outline-offset-2"
            >
              <input
                type="checkbox"
                checked={value.allergens.includes(allergen)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    allergens: event.target.checked
                      ? [...value.allergens, allergen]
                      : value.allergens.filter((item) => item !== allergen),
                  })
                }
                className="size-4 accent-leaf-800 outline-none"
              />
              {allergenWord(allergen)}
            </label>
          ))}
        </div>
        <div className="mt-4">
          <Field
            label="Something else"
            value={value.other}
            onChange={(event) => onChange({ ...value, other: event.target.value })}
            placeholder="Sesame, mustard"
            hint="Restaurants do not label these, so we cannot filter them. We will remind you to check."
          />
        </div>
      </fieldset>
    </>
  );
}
