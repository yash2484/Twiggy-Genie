import { LOCALITIES } from "@/domain/localities";
import type { ProfileBody } from "./save-profile";

/** Ready-made guests, so a first visit reaches real food rules in one tap. */
export const GUEST_PRESETS: { title: string; detail: string; profile: ProfileBody }[] = [
  {
    title: "Vegetarian, no peanuts",
    detail: "Indiranagar, Bengaluru. Up to ₹500",
    profile: {
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
      city: "Bengaluru",
      address: "Indiranagar",
      location: LOCALITIES.Bengaluru.Indiranagar,
    },
  },
  {
    title: "Jain food",
    detail: "Bandra West, Mumbai. No limit",
    profile: {
      diet: "jain",
      allergens: [],
      budget: null,
      city: "Mumbai",
      address: "Bandra West",
      location: LOCALITIES.Mumbai["Bandra West"],
    },
  },
  {
    title: "Everything except shellfish",
    detail: "Adyar, Chennai. Up to ₹2,500",
    profile: {
      diet: "nonveg",
      allergens: ["shellfish"],
      budget: 2500,
      city: "Chennai",
      address: "Adyar",
      location: LOCALITIES.Chennai.Adyar,
    },
  },
];
