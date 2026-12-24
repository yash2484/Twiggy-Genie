"use client";

import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Sheet } from "../ui/sheet";
import {
  CUISINE_OPTIONS,
  type ExploreFilters,
  howManySet,
  type Options,
  PRICE_OPTIONS,
  SORT_OPTIONS,
  SPICE_OPTIONS,
  TIME_OPTIONS,
} from "./filters";

interface FilterProps {
  filters: ExploreFilters;
  onChange: (change: Partial<ExploreFilters>) => void;
}

const NO_LIMITS = { price: "", time: "", spice: "" };

/** Wide screens: every filter in view beside the food, and it stays there while the food scrolls. */
export function FilterPanel({ filters, onChange }: FilterProps) {
  const cleared = { ...NO_LIMITS, cuisine: "" };
  return (
    <aside
      aria-label="Filters"
      // On a short screen the panel scrolls by itself. Its scrollbar shows up when it is pointed at.
      className="sticky top-16 -mx-2 hidden max-h-[calc(100dvh-4rem)] self-start overflow-y-auto px-2 pb-3 [scrollbar-color:transparent_transparent] hover:[scrollbar-color:var(--color-line-strong)_transparent] xl:block"
    >
      <div className="flex h-13 items-center justify-between">
        <h2 className="text-lg">Filters</h2>
        {howManySet(filters, cleared) > 0 && (
          <Button variant="quiet" size="sm" onClick={() => onChange(cleared)}>
            Clear all
          </Button>
        )}
      </div>
      <Choices
        legend="Cuisine"
        options={CUISINE_OPTIONS}
        value={filters.cuisine}
        onChange={(cuisine) => onChange({ cuisine })}
      />
      <Limits filters={filters} onChange={onChange} />
    </aside>
  );
}

/** Narrower screens: one button, and a sheet with what does not fit beside it. */
export function FilterButton({
  filters,
  onChange,
  found,
}: FilterProps & {
  /** How much the filters leave, or null while that is being worked out. */
  found: number | null;
}) {
  const [open, setOpen] = useState(false);
  const cleared = { ...NO_LIMITS, sort: "" };
  const set = howManySet(filters, cleared);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 font-medium transition-colors hover:border-leaf-700 hover:bg-leaf-50",
          set > 0 ? "border-leaf-700 bg-leaf-50 text-leaf-900" : "border-line-strong bg-surface",
        )}
      >
        <SlidersHorizontal aria-hidden size={17} />
        <span className="numeric">
          Filter and sort
          {set > 0 && (
            <>
              {" · "}
              {set}
              <span className="sr-only"> in use</span>
            </>
          )}
        </span>
      </button>
      {open && (
        <Sheet
          title="Filter and sort"
          onClose={() => setOpen(false)}
          footer={(close) => (
            <div className="flex items-center gap-3">
              {set > 0 && (
                <Button variant="quiet" onClick={() => onChange(cleared)}>
                  Clear all
                </Button>
              )}
              <Button className="numeric flex-1" onClick={close}>
                {found ? `Show ${found} menu ${found === 1 ? "item" : "items"}` : "Show results"}
              </Button>
            </div>
          )}
        >
          <Choices
            legend="Sort by"
            options={SORT_OPTIONS}
            value={filters.sort}
            onChange={(sort) => onChange({ sort })}
            pills
          />
          <Limits filters={filters} onChange={onChange} pills />
        </Sheet>
      )}
    </>
  );
}

function Limits({ filters, onChange, pills }: FilterProps & { pills?: boolean }) {
  return (
    <>
      <Choices
        legend="Price"
        options={PRICE_OPTIONS}
        value={filters.price}
        onChange={(price) => onChange({ price })}
        pills={pills}
      />
      <Choices
        legend="Delivery time"
        options={TIME_OPTIONS}
        value={filters.time}
        onChange={(time) => onChange({ time })}
        pills={pills}
      />
      <Choices
        legend="Spice"
        options={SPICE_OPTIONS}
        value={filters.spice}
        onChange={(spice) => onChange({ spice })}
        pills={pills}
      />
    </>
  );
}

function Choices({
  legend,
  options,
  value,
  onChange,
  pills = false,
}: {
  legend: string;
  options: Options;
  value: string;
  onChange: (value: string) => void;
  /** Bigger targets for a finger, side by side to keep the sheet short. */
  pills?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={cn("border-line border-t", pills ? "py-3.5 first:border-t-0" : "py-2.5")}>
      <legend className={cn("float-left w-full font-semibold", pills ? "mb-2" : "mb-1")}>
        {legend}
      </legend>
      <div className={cn("clear-both", pills && "flex flex-wrap gap-2")}>
        {options.map(([option, text]) => (
          <label
            key={option}
            className={cn(
              "flex cursor-pointer items-center has-focus-visible:outline-2 has-focus-visible:outline-leaf-700",
              pills
                ? "min-h-11 gap-2 rounded-full border border-line-strong px-4 font-medium transition-colors hover:border-leaf-700 has-checked:border-leaf-800 has-checked:bg-leaf-50 has-focus-visible:outline-offset-2"
                : "-mx-2 min-h-7.5 gap-2.5 rounded-control px-2 hover:bg-leaf-100 has-checked:font-semibold has-focus-visible:-outline-offset-2",
            )}
          >
            <input
              type="radio"
              name={name}
              checked={value === option}
              onChange={() => onChange(option)}
              className="size-4 shrink-0 accent-leaf-800 outline-none"
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
