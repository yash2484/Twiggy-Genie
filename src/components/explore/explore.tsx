"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  memo,
  startTransition,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useState,
} from "react";
import { api } from "@/client/api";
import { useProfile } from "@/client/profile-context";
import type { ToolOutput } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import { type DishList, useTicketList } from "../food/add-control";
import { DishCard } from "../food/dish-card";
import { DishRow } from "../food/dish-row";
import { allergenWord, DIET_WORDS, listWords } from "../food/format";
import { PhotoNote } from "../food/photo-note";
import { type DishVersions, groupVersions } from "../food/versions";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Notice } from "../ui/notice";
import { Rail, RailArrows, useRail } from "../ui/rail";
import { DishCardSkeleton, Skeleton } from "../ui/skeleton";
import { FilterButton, FilterPanel } from "./filter-controls";
import {
  CUISINE_OPTIONS,
  type ExploreFilters,
  readFilters,
  SORT_OPTIONS,
  toSearch,
  writeFilters,
} from "./filters";

type SearchResult = ToolOutput<"search_restaurants">;

const NO_FILTERS: ExploreFilters = { q: "", cuisine: "", price: "", time: "", spice: "", sort: "" };

export function Explore() {
  // The URL holds the filters, and it changes a moment after a tap. The page shows the tap at once.
  const [filters, show] = useOptimistic(readFilters(useSearchParams()));
  const profile = useProfile();
  const search = toSearch(filters);
  const { data, error, isPending, isPlaceholderData, refetch } = useQuery({
    queryKey: ["search", search],
    queryFn: () => api.search(search),
    placeholderData: keepPreviousData,
  });

  const update = (change: Partial<ExploreFilters>) => {
    const next = { ...filters, ...change };
    const query = writeFilters(next);
    startTransition(() => {
      show(next);
      // Not the router, which would ask the server for a page that has not changed.
      window.history.replaceState(null, "", query ? `/explore?${query}` : "/explore");
    });
  };

  // A long list takes a slow phone a while to draw. The filters stay quick by going first.
  const results = useDeferredValue(data);

  return (
    <div className="px-4 pt-6 pb-16 sm:px-6">
      <h1 className="text-3xl">Explore {profile.city}</h1>
      <div className="mt-4 xl:grid xl:grid-cols-[12rem_minmax(0,1fr)] xl:gap-x-8">
        <FilterPanel filters={filters} onChange={update} />
        <div className="min-w-0">
          <div className="flex gap-3">
            <SearchBox value={filters.q} onChange={(q) => update({ q })} />
            <SortBy value={filters.sort} onChange={(sort) => update({ sort })} />
          </div>
          <div className="relative -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 xl:hidden">
            <FilterButton
              filters={filters}
              onChange={update}
              found={data && !isPlaceholderData ? data.total_dishes : null}
            />
            <CuisineTabs value={filters.cuisine} onChange={(cuisine) => update({ cuisine })} />
          </div>

          {error ? (
            <Notice
              title="We could not load restaurants"
              action={<Button onClick={() => refetch()}>Try again</Button>}
            >
              {error.message}
            </Notice>
          ) : isPending || !results ? (
            <ExploreSkeleton />
          ) : (
            <div
              className={cn(
                "transition-opacity",
                (isPlaceholderData || results !== data) && "opacity-60",
              )}
            >
              <ResultSummary result={results} />
              {results.restaurants.length === 0 ? (
                <Notice
                  title="Nothing here fits"
                  action={
                    <Button onClick={() => update(NO_FILTERS)}>Clear search and filters</Button>
                  }
                >
                  No open restaurant in {results.city} has a dish that meets all of this. Your food
                  rules stay on either way.
                </Notice>
              ) : (
                <Restaurants result={results} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const Restaurants = memo(function Restaurants({ result }: { result: SearchResult }) {
  const list = useTicketList();
  // A kitchen lists one dish several times. Here each dish appears once, with its versions.
  const found = useMemo(
    () =>
      result.restaurants.map((restaurant) => ({
        restaurant,
        dishes: groupVersions(restaurant.dishes),
      })),
    [result],
  );
  // A search for "dosa" leaves a dish or two in each place. A row of cards would be mostly empty.
  const narrow = found.every(({ dishes }) => dishes.length <= 2);
  return (
    <>
      {found.map(({ restaurant, dishes }) => (
        <RestaurantResult
          key={restaurant.restaurant_id}
          restaurant={restaurant}
          dishes={dishes}
          avoid={result.applied.allergens}
          list={list}
          asRows={narrow}
        />
      ))}
      <PhotoNote />
    </>
  );
});

const RestaurantResult = memo(function RestaurantResult({
  restaurant,
  dishes,
  avoid,
  list,
  asRows,
}: {
  restaurant: SearchResult["restaurants"][number];
  dishes: DishVersions[];
  avoid: readonly Allergen[];
  list: DishList;
  asRows: boolean;
}) {
  const { restaurant_id, name } = restaurant;
  const rail = useRail(dishes.length);
  const [notes, setNotes] = useState<HTMLElement | null>(null);
  return (
    // Off screen, the browser skips the work of laying it out. That also cuts off whatever reaches
    // outside the section, so the section itself is as wide as the row that runs to the edge.
    <section className="-mx-4 px-4 [contain-intrinsic-size:auto_27rem] [content-visibility:auto] sm:-mx-1 sm:px-1">
      <div className="border-line border-t pt-5 pb-4">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-2xl">
              <Link
                href={`/explore/${restaurant_id}`}
                className="underline-offset-4 hover:underline"
              >
                {name}
              </Link>
            </h2>
            <p className="numeric mt-1 text-ink-soft">
              {restaurant.cuisine} · rated {restaurant.rating} · {restaurant.travel_minutes} min
              away
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <Link
              href={`/explore/${restaurant_id}`}
              className="-mr-2 inline-flex min-h-9 items-center gap-1 rounded-control px-2 font-semibold text-leaf-800 hover:bg-leaf-100"
            >
              Full menu<span className="sr-only"> of {name}</span>
              <ChevronRight aria-hidden size={17} />
            </Link>
            {!asRows && <RailArrows rail={rail} name={name} />}
          </div>
        </div>
        {asRows ? (
          <ul className="-my-3">
            {dishes.map((dish) => (
              <DishRow key={dish.versions[0].dish_id} dish={dish} avoid={avoid} list={list} />
            ))}
          </ul>
        ) : (
          <>
            <Rail rail={rail}>
              {dishes.map((dish) => (
                <DishCard
                  key={dish.versions[0].dish_id}
                  dish={dish}
                  avoid={avoid}
                  list={list}
                  notes={notes}
                />
              ))}
            </Rail>
            <div ref={setNotes} />
          </>
        )}
      </div>
    </section>
  );
});

function ExploreSkeleton() {
  return (
    <div className="mt-6 space-y-9 overflow-hidden">
      {["a", "b", "c"].map((restaurant) => (
        <div key={restaurant}>
          <Skeleton className="h-7 w-56" />
          <div className="mt-4 flex gap-3 sm:gap-4">
            {["a", "b", "c", "d"].map((dish) => (
              <DishCardSkeleton key={dish} />
            ))}
          </div>
        </div>
      ))}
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
    <div className="relative min-w-0 flex-1">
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
    <fieldset className="flex shrink-0 gap-2">
      <legend className="sr-only">Cuisine</legend>
      {CUISINE_OPTIONS.map(([cuisine, text]) => (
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
          {text}
        </button>
      ))}
    </fieldset>
  );
}

/** Beside the search box on wide screens. On narrower ones it is in the filter sheet. */
function SortBy({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="hidden shrink-0 xl:block">
      <span className="sr-only">Sort by</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-13 rounded-control border bg-surface pr-2 pl-3.5 font-medium",
          value ? "border-leaf-700 bg-leaf-50 text-leaf-900" : "border-line-strong",
        )}
      >
        {SORT_OPTIONS.map(([option, text]) => (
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
          {total_dishes} menu {total_dishes === 1 ? "item" : "items"} at {total_restaurants}{" "}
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
