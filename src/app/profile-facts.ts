import type { ProfileFacts } from "@/components/shell/profile-summary";
import { paiseToRupees } from "@/domain/money";
import type { Profile } from "@/server/identity/profiles";

/** What the browser may know of a profile. The coordinates stay on the server. */
export function profileFacts(profile: Profile): ProfileFacts {
  return {
    city: profile.city,
    area: profile.addressLine,
    diet: profile.diet,
    allergens: profile.allergens,
    unverifiableAllergens: profile.unverifiableAllergens,
    version: profile.version,
    budget: profile.budgetPaise === null ? null : paiseToRupees(profile.budgetPaise),
  };
}
