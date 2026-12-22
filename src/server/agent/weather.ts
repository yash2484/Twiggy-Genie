import { z } from "zod";
import { CITY_CENTRES, type City } from "@/domain/cities";

/** Only weather that changes what people feel like eating. */
export type Weather = "rain" | "hot" | "cold";

const answer = z.object({
  current: z.object({ apparent_temperature: z.number(), weather_code: z.number() }),
});

/** WMO codes from drizzle to thunderstorms, without fog (45 to 48) and snow (71 to 77, 85, 86). */
const isRain = (code: number) =>
  (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;

/**
 * The weather in a city from Open-Meteo, which needs no key. It is a nicety: any failure or delay
 * means no weather. Only the public city centre is sent, never the user's address.
 */
export async function weatherIn(city: City): Promise<Weather | null> {
  const { lat, lng } = CITY_CENTRES[city];
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lng));
  url.searchParams.set("current", "apparent_temperature,weather_code");
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(800),
      // One request a city every half hour, however many people are ordering.
      next: { revalidate: 1800 },
    });
    if (!response.ok) return null;
    const { current } = answer.parse(await response.json());
    if (isRain(current.weather_code)) return "rain";
    if (current.apparent_temperature >= 35) return "hot";
    if (current.apparent_temperature <= 16) return "cold";
    return null;
  } catch {
    return null;
  }
}
