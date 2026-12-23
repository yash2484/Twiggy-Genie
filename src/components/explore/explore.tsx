"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { api } from "@/client/api";
import { useProfile } from "@/client/profile-context";
import type { ToolOutput } from "@/contract/tools";
import { TicketDish } from "../food/dish-row";
import { allergenWord, DIET_WORDS, listWords } from "../food/format";
import { PhotoNote } from "../food/photo-note";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Notice } from "../ui/notice";
import { DishRowSkeleton } from "../ui/skeleton";
import {
  CUISINES,
  type ExploreFilters,
  PRICE_OPTIONS,
  readFilters,
  SORT_OPTIONS,
  SPICE_OPTIONS,
  TIME_OPTIONS,
  toSearch,
  writeFilters,
} from "./filters";

type SearchResult = ToolOutput<"search_restaurants">;

const NO_FILTERS: ExploreFilters = { q: "", cuisine: "", price: "", time: "", spice: "", sort: "" };

export function Explore() {
  const router = useRouter();
  const filters = readFilters(useSearchParams());
  const profile = useProfile();
  const search = toSearch(filters);
  const { data, error, isPending, isPlaceholderData, refetch } = useQuery({
    queryKey: ["search", search],
    queryFn: () => api.search(search),
    placeholderData: keepPreviousData,
  });

  const update = (change: Partial<ExploreFilters>) => {
    const query = writeFilters({ ...filters, ...change });
    router.replace(query ? `/explore?${query}` : "/explore", { scroll: false });
  };

  return (
    <div className="px-4 pt-6 pb-16 sm:px-6">
      <h1 className="text-3xl">Explore {profile.city}</h1>
      <SearchBox value={filters.q} onChange={(q) => update({ q })} />
      <CuisineTabs value={filters.cuisine} onChange={(cuisine) => update({ cuisine })} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Choice
          label="Price"
          options={PRICE_OPTIONS}
          value={filters.price}
          onChange={(price) => update({ price })}
        />
        <Choice
          label="Delivery time"
          options={TIME_OPTIONS}
          value={filters.time}
          onChange={(time) => update({ time })}
        />
        <Choice
          label="Spice"
          options={SPICE_OPTIONS}
          value={filters.spice}
          onChange={(spice) => update({ spice })}
        />
        <Choice
          label="Sort by"
          options={SORT_OPTIONS}
          value={filters.sort}
          onChange={(sort) => update({ sort })}
        />
      </div>

      {error ? (
        <Notice
          title="We could not load restaurants"
          action={<Button onClick={() => refetch()}>Try again</Button>}
        >
          {error.message}
        </Notice>
      ) : isPending ? (
        <div className="mt-6 grid gap-x-10 xl:grid-cols-2">
          {["a", "b", "c", "d", "e", "f"].map((key) => (
            <DishRowSkeleton key={key} />
          ))}
        </div>
      ) : (
        <div className={cn("transition-opacity", isPlaceholderData && "opacity-60")}>
          <ResultSummary result={data} />
          {data.restaurants.length === 0 ? (
            <Notice
              title="Nothing here fits"
              action={<Button onClick={() => update(NO_FILTERS)}>Clear search and filters</Button>}
            >
              No open restaurant in {data.city} has a dish that meets all of this. Your food rules
              stay on either way.
            </Notice>
          ) : (
            data.restaurants.map((restaurant) => (
              <section key={restaurant.restaurant_id} className="border-line border-t pt-6 pb-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="text-2xl">
                    <Link
                      href={`/explore/${restaurant.restaurant_id}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {restaurant.name}
                    </Link>
                  </h2>
                  <p className="numeric text-ink-soft">
                    {restaurant.cuisine} · rated {restaurant.rating} · {restaurant.travel_minutes}{" "}
                    min away
                  </p>
                </div>
                <ul className="grid gap-x-10 xl:grid-cols-2">
                  {restaurant.dishes.slice(0, 2).map((dish) => (
                    <TicketDish key={dish.dish_id} dish={dish} avoid={data.applied.allergens} />
                  ))}
                </ul>
                <Link
                  href={`/explore/${restaurant.restaurant_id}`}
                  className="-ml-2 mb-3 inline-flex min-h-9 items-center gap-1 rounded-control px-2 font-semibold text-leaf-800 hover:bg-leaf-100"
                >
                  {restaurant.match_count > 2
                    ? `${restaurant.match_count - 2} more like this, and the full menu`
                    : "Full menu"}
                  <ChevronRight aria-hidden size={17} />
                </Link>
              </section>
            ))
          )}
          {data.restaurants.length > 0 && <PhotoNote />}
        </div>
      )}
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const id = useId();
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(timer);
  });
  return (
    <div className="relative mt-4 max-w-2xl">
      <label htmlFor={id} className="sr-only">
        Search dishes and restaurants
      </label>
      <Search
        aria-hidden
        size={20}
        className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-soft"
      />
      <input
        id={id}
        type="search"
        value={text}
        maxLength={80}
        onChange={(event) => setText(event.target.value)}
        placeholder="Dosa, paneer biryani, Tadka Express"
        className="h-13 w-full rounded-control border border-line-strong bg-surface pr-4 pl-12 text-lg placeholder:text-ink-soft"
      />
    </div>
  );
}

function CuisineTabs({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    // A fieldset will not shrink below its content unless told to, so min-w-0 is what lets it scroll.
    <fieldset className="-mx-4 mt-4 flex min-w-0 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
      <legend className="sr-only">Cuisine</legend>
      {["", ...CUISINES].map((cuisine) => (
        <button
          key={cuisine}
          type="button"
          aria-pressed={value === cuisine}
          onClick={() => onChange(cuisine)}
          className={cn(
            "min-h-10 shrink-0 rounded-full border px-4 font-medium transition-colors",
            value === cuisine
              ? "border-leaf-800 bg-leaf-800 text-white"
              : "border-line-strong bg-surface hover:border-leaf-700 hover:bg-leaf-50",
          )}
        >
          {cuisine || "All food"}
        </button>
      ))}
    </fieldset>
  );
}

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "min-h-10 rounded-control border bg-surface pr-2 pl-3 font-medium",
          value ? "border-leaf-700 bg-leaf-50 text-leaf-900" : "border-line-strong",
        )}
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Counts come from the server. The page never works out for itself what was left out. */
function ResultSummary({ result }: { result: SearchResult }) {
  const { applied, excluded, total_dishes, total_restaurants } = result;
  const avoided = listWords(applied.allergens.map(allergenWord));
  const left = [
    excluded.diet > 0 && `${excluded.diet} outside ${DIET_WORDS[applied.diet].toLowerCase()}`,
    excluded.allergen > 0 && `${excluded.allergen} with ${avoided} listed`,
    excluded.closed > 0 && `${excluded.closed} at closed restaurants`,
  ].filter((part) => part !== false);
  return (
    <div className="mt-6 mb-5 text-ink-soft" aria-live="polite">
      <p>
        <span className="numeric font-semibold text-ink">
          {total_dishes} {total_dishes === 1 ? "dish" : "dishes"} at {total_restaurants}{" "}
          {total_restaurants === 1 ? "restaurant" : "restaurants"}
        </span>{" "}
        you can order.
        {left.length > 0 && <span className="numeric"> Left out: {left.join(", ")}.</span>}
      </p>
      {result.warnings.map((warning) => (
        <p key={warning} className="mt-1 text-caution">
          {warning}
        </p>
      ))}
    </div>
  );
}
