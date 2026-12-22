/**
 * City centres are the delivery point for profiles that have a city but no address, which is
 * what `POST /api/eval/token` sends. They are ordinary public coordinates, not dataset values.
 */
export const CITY_CENTRES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
} as const;

export type City = keyof typeof CITY_CENTRES;

export const CITIES = Object.keys(CITY_CENTRES) as [City, ...City[]];

const CITY_ALIASES = new Map<string, City>([
  ["bangalore", "Bengaluru"],
  ["bombay", "Mumbai"],
  ["new delhi", "Delhi"],
  ["madras", "Chennai"],
  ["poona", "Pune"],
]);

export function parseCity(input: string): City | null {
  const key = input.trim().toLowerCase();
  return CITIES.find((city) => city.toLowerCase() === key) ?? CITY_ALIASES.get(key) ?? null;
}
