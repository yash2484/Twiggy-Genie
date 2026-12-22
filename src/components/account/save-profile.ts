import type { City } from "@/domain/cities";
import type { Diet } from "@/domain/diet";
import type { Coordinates } from "@/domain/eta";

export interface ProfileBody {
  diet: Diet;
  allergens: string[];
  budget: number | null;
  city: City;
  address: string | null;
  location: Coordinates | undefined;
  /** The profile this form was filled from. The save is refused if it has changed since. */
  version?: number;
}

/** Returns an error message, or null when the profile was saved. */
export async function saveProfile(profile: ProfileBody): Promise<string | null> {
  try {
    const response = await fetch("/api/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(profile),
    });
    if (response.ok) return null;
    const body = await response.json().catch(() => null);
    return body?.error?.message ?? "We could not save that. Try again.";
  } catch {
    return "We could not reach Twiggy. Check your connection and try again.";
  }
}
