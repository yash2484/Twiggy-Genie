import type { City } from "@/domain/cities";
import type { Diet } from "@/domain/diet";
import type { Usual } from "./memory";
import type { Weather } from "./weather";
import type { ExampleQuestion } from "./worked-example";

const FOR_WEATHER: Record<Weather, { greeting: (city: City) => string; starter: string }> = {
  rain: {
    greeting: (city) => `It's raining in ${city}. Something hot?`,
    starter: "Something hot and crispy for this rain",
  },
  hot: {
    greeting: (city) => `Hot day in ${city}. Something light?`,
    starter: "Something light, it's too hot to eat heavy",
  },
  cold: {
    greeting: (city) => `Cold out in ${city}. Something warming?`,
    starter: "Something warm and filling for this cold",
  },
};

/** Three is where a dish counts as spicy and one is where it is still mild, as the tool says. */
const SPICY = { min_spice: 3 };
const MILD = { max_spice: 1 };
const FAST = { max_eta_minutes: 30 };
const WELL_RATED = { min_rating: 4 };

/** Close to the sentence the brief opens with. It has an answer in every city. */
const SPICY_AND_FAST: ExampleQuestion = {
  question: "Something spicy, up to ₹300, in 30 minutes",
  search: { max_price: 300, ...SPICY, ...FAST },
};

interface Meal {
  greeting: string;
  /**
   * The starter that is shown worked out. Every promise in its words has to be in its search, so it
   * names no dish and no meal: not every city, diet and allergy has those, and no label says "light".
   */
  example: ExampleQuestion;
  starters: string[];
}

function mealAt(hour: number, diet: Diet): Meal {
  if (hour >= 5 && hour < 11) {
    return {
      greeting: "Morning. What's for breakfast?",
      example: {
        question: "Something mild from somewhere well rated",
        search: { ...MILD, ...WELL_RATED },
      },
      starters: ["A light breakfast under ₹150", "Dosa for breakfast"],
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      greeting: "Lunch time. What sounds good?",
      // Hardly any Jain dish is spicy, and in Delhi none is.
      example:
        diet === "jain"
          ? { question: "Whatever gets here fastest", search: { sort: "eta" } }
          : SPICY_AND_FAST,
      starters: ["Something filling for lunch under ₹250"],
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      greeting: "Evening. Something to snack on?",
      example: {
        question: "Anything up to ₹250 that gets here fast",
        search: { max_price: 250, ...FAST },
      },
      starters: ["Something sweet"],
    };
  }
  if (hour >= 19 && hour < 23) {
    return {
      greeting: "Dinner time. What are you hungry for?",
      example:
        diet === "jain"
          ? { question: "Something mild, up to ₹300", search: { max_price: 300, ...MILD } }
          : SPICY_AND_FAST,
      starters: [
        diet === "nonveg" ? "Biryani for dinner" : "Paneer for dinner, not too spicy",
        "Dinner for two under ₹600",
      ],
    };
  }
  return {
    greeting: "Up late? What are you craving?",
    example: { question: "Something mild, up to ₹250", search: { max_price: 250, ...MILD } },
    starters: ["Who is still open near me?"],
  };
}

/** What the empty chat offers: from the weather, the hour in India, their diet and past orders. */
export function openingFor(
  now: Date,
  profile: { diet: Diet; city: City },
  usual: Usual[],
  weather: Weather | null,
): Meal {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const meal = mealAt(hour, profile.diet);
  const [favourite] = usual;
  const outside = weather && FOR_WEATHER[weather];
  return {
    greeting: outside?.greeting(profile.city) ?? meal.greeting,
    example: meal.example,
    starters: [
      ...(outside ? [outside.starter] : []),
      ...(favourite && favourite.times > 1 ? [`My usual ${favourite.name}`] : []),
      ...meal.starters,
      "Kuch teekha khana hai, jaldi",
    ],
  };
}
