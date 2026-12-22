"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { ALLERGENS, type Allergen } from "@/domain/allergens";
import { CITIES, type City } from "@/domain/cities";
import { DIETS, type Diet } from "@/domain/diet";
import { LOCALITIES } from "@/domain/localities";
import { allergenWord } from "../food/format";
import type { ProfileFacts } from "../shell/profile-summary";
import { Button } from "../ui/button";
import { controlClass, Field } from "../ui/field";
import { saveProfile } from "./save-profile";

const DIET_CHOICES: Record<Diet, { title: string; detail: string }> = {
  veg: { title: "Vegetarian", detail: "No meat, fish or egg" },
  eggetarian: { title: "Vegetarian and egg", detail: "Egg is fine, meat and fish are not" },
  jain: { title: "Jain", detail: "Only dishes the restaurant marks Jain-friendly" },
  nonveg: { title: "I eat everything", detail: "No diet filter" },
};

const choiceClass =
  "flex cursor-pointer items-start gap-3 rounded-control border border-line-strong bg-surface px-3.5 py-3 transition-colors hover:border-leaf-700 has-checked:border-leaf-800 has-checked:bg-leaf-50 has-focus-visible:outline-2 has-focus-visible:outline-leaf-700 has-focus-visible:outline-offset-2";

/** "14, 6th Main, Indiranagar" was built from a door line and an area. Take it apart again. */
function splitAddress(city: City, address: string | null): { area: string; door: string } {
  const area = Object.keys(LOCALITIES[city]).find((name) => address?.endsWith(name)) ?? "";
  const door = (address ?? "").slice(0, (address ?? "").length - area.length);
  return { area, door: door.replace(/,\s*$/, "") };
}

export function ProfileForm({
  initial,
  submitLabel,
}: {
  initial: ProfileFacts | null;
  submitLabel: string;
}) {
  const router = useRouter();
  const ids = { city: useId(), area: useId() };
  const [city, setCity] = useState<City>(initial?.city ?? "Bengaluru");
  const start = splitAddress(city, initial?.area ?? null);
  const [area, setArea] = useState(start.area);
  const [door, setDoor] = useState(start.door);
  const [diet, setDiet] = useState<Diet | null>(initial?.diet ?? null);
  const [allergens, setAllergens] = useState<Allergen[]>(initial?.allergens ?? []);
  const [other, setOther] = useState(initial?.unverifiableAllergens.join(", ") ?? "");
  const [budget, setBudget] = useState(initial?.budget?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!diet) return setError("Choose what you eat, so we can leave the rest out.");
    setSaving(true);
    setError(null);
    const problem = await saveProfile({
      diet,
      allergens: [...allergens, ...other.split(",").map((word) => word.trim())].filter(Boolean),
      budget: budget.trim() ? Number(budget) : null,
      city,
      address: [door.trim(), area].filter(Boolean).join(", ") || null,
      location: LOCALITIES[city][area],
      version: initial?.version,
    });
    if (problem) {
      setSaving(false);
      return setError(problem);
    }
    router.push("/");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-9">
      <fieldset>
        <legend className="font-semibold text-xl">What do you eat?</legend>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {DIETS.map((value) => (
            <label key={value} className={choiceClass}>
              <input
                type="radio"
                name="diet"
                value={value}
                checked={diet === value}
                onChange={() => setDiet(value)}
                className="mt-1 size-4 accent-leaf-800 outline-none"
              />
              <span>
                <span className="block font-semibold leading-snug">
                  {DIET_CHOICES[value].title}
                </span>
                <span className="block text-ink-soft text-sm leading-snug">
                  {DIET_CHOICES[value].detail}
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
                checked={allergens.includes(allergen)}
                onChange={(event) =>
                  setAllergens((current) =>
                    event.target.checked
                      ? [...current, allergen]
                      : current.filter((item) => item !== allergen),
                  )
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
            value={other}
            onChange={(event) => setOther(event.target.value)}
            placeholder="Sesame, mustard"
            hint="Restaurants do not label these, so we cannot filter them. We will remind you to check."
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 font-semibold text-xl">Where should it go?</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.city} className="mb-1.5 block font-semibold">
              City
            </label>
            <select
              id={ids.city}
              value={city}
              onChange={(event) => {
                setCity(event.target.value as City);
                setArea("");
              }}
              className={controlClass}
            >
              {CITIES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.area} className="mb-1.5 block font-semibold">
              Area
            </label>
            <select
              id={ids.area}
              value={area}
              onChange={(event) => setArea(event.target.value)}
              className={controlClass}
            >
              <option value="">City centre</option>
              {Object.keys(LOCALITIES[city]).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
        </div>
        <Field
          label="Flat and street"
          value={door}
          onChange={(event) => setDoor(event.target.value)}
          maxLength={120}
          autoComplete="street-address"
          placeholder="14, 6th Main"
          hint="Optional. Nothing is really delivered."
        />
      </fieldset>

      <Field
        label="Usual budget for one order"
        value={budget}
        onChange={(event) => setBudget(event.target.value)}
        type="number"
        min={1}
        max={1_000_000}
        inputMode="numeric"
        placeholder="500"
        hint="In rupees. Leave it empty for no limit. Going over always needs your yes, twice."
      />

      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3.5 py-3 text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" pending={saving}>
        {submitLabel}
      </Button>
    </form>
  );
}
