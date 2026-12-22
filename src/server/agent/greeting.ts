import type { Diet } from "@/domain/diet";
import type { Usual } from "./memory";

/** What the empty chat offers. It depends on the hour in India, their diet and what they order. */
export function openingFor(
  now: Date,
  profile: { diet: Diet; budgetPaise: number | null },
  usual: Usual[],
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
  return {
    greeting: meal.greeting,
    starters: [
      ...(favourite && favourite.times > 1 ? [`My usual ${favourite.name}`] : []),
      ...meal.starters,
      "Kuch teekha khana hai, jaldi",
    ],
  };
}
