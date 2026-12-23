"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { CITIES, type City } from "@/domain/cities";
import { LOCALITIES } from "@/domain/localities";
import type { ProfileFacts } from "../shell/profile-summary";
import { Button } from "../ui/button";
import { controlClass, Field } from "../ui/field";
import { allAllergens, type FoodRules, FoodRulesFields, NO_RULES } from "./food-rules";
import { saveProfile } from "./save-profile";

/** "14, 6th Main, Indiranagar" was built from a door line and an area. Take it apart again. */
function splitAddress(city: City, address: string | null): { area: string; door: string } {
  const area = Object.keys(LOCALITIES[city]).find((name) => address?.endsWith(name)) ?? "";
  const door = (address ?? "").slice(0, (address ?? "").length - area.length);
  return { area, door: door.replace(/,\s*$/, "") };
}

export function ProfileForm({
  initial,
  submitLabel,
  returnTo = "/",
}: {
  initial: ProfileFacts | null;
  submitLabel: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const ids = { city: useId(), area: useId() };
  const [city, setCity] = useState<City>(initial?.city ?? "Bengaluru");
  const start = splitAddress(city, initial?.area ?? null);
  const [area, setArea] = useState(start.area);
  const [door, setDoor] = useState(start.door);
  const [rules, setRules] = useState<FoodRules>(
    initial
      ? {
          diet: initial.diet,
          allergens: initial.allergens,
          other: initial.unverifiableAllergens.join(", "),
        }
      : NO_RULES,
  );
  const [budget, setBudget] = useState(initial?.budget?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!rules.diet) return setError("Choose what you eat, so we can leave the rest out.");
    setSaving(true);
    setError(null);
    const problem = await saveProfile({
      diet: rules.diet,
      allergens: allAllergens(rules),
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
    router.push(returnTo);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-9">
      <FoodRulesFields value={rules} onChange={setRules} />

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
