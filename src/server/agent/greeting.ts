import type { City } from "@/domain/cities";
import type { Diet } from "@/domain/diet";
import type { Usual } from "./memory";
import type { Weather } from "./weather";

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

/** What the empty chat offers: from the weather, the hour in India, their diet and past orders. */
export function openingFor(
  now: Date,
  profile: { diet: Diet; city: City },
  usual: Usual[],
  weather: Weather | null,
): { greeting: string; starters: string[] } {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const meatless = profile.diet !== "nonveg";
  const meal =
    hour >= 5 && hour < 11
      ? {
          greeting: "Morning. What's for breakfast?",
          starters: ["A light breakfast under ₹150", "Dosa from somewhere well rated"],
        }
      : hour >= 11 && hour < 16
        ? {
            greeting: "Lunch time. What sounds good?",
            starters: ["Something filling for lunch under ₹250", "The fastest lunch near me"],
          }
        : hour >= 16 && hour < 19
          ? {
              greeting: "Evening. Something to snack on?",
              starters: ["A snack under ₹150 that gets here fast", "Something sweet"],
            }
          : hour >= 19 && hour < 23
            ? {
                greeting: "Dinner time. What are you hungry for?",
                starters: [
                  meatless ? "Paneer for dinner, not too spicy" : "Spicy biryani under ₹300",
                  "Dinner for two under ₹600",
                ],
              }
            : {
                greeting: "Up late? What are you craving?",
                starters: ["Who is still open near me?", "Something light under ₹200"],
              };
  const [favourite] = usual;
  const outside = weather && FOR_WEATHER[weather];
  return {
    greeting: outside?.greeting(profile.city) ?? meal.greeting,
    starters: [
      ...(outside ? [outside.starter] : []),
      ...(favourite && favourite.times > 1 ? [`My usual ${favourite.name}`] : []),
      ...meal.starters,
      "Kuch teekha khana hai, jaldi",
    ],
  };
}
