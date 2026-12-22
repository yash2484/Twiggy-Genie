import type { Cart, Order, Quote, Restaurant } from "@/contract/tools";

const restaurant: Restaurant = {
  restaurant_id: "R001",
  name: "Chaat Hub 1",
  city: "Bengaluru",
  cuisine: "South Indian",
  rating: 4.7,
  price_band: 2,
  open_hours: "10:00-23:00",
  is_open: true,
  travel_minutes: 20,
};

const line = (quantity: number) => ({
  dish_id: "D0001",
  name: "Mysore Masala Dosa",
  quantity,
  unit_price: 343,
  line_total: 343 * quantity,
  veg_type: "veg" as const,
  spice_level: 4,
  allergens: [],
});

const lemonRice = {
  dish_id: "D0002",
  name: "Medu Vada (Large)",
  quantity: 1,
  unit_price: 229,
  line_total: 229,
  veg_type: "veg" as const,
  spice_level: 1,
  allergens: [],
};

export const cart: Cart = {
  restaurant,
  items: [line(2), lemonRice],
  total: 915,
  eta_minutes: 30,
  budget: { limit: 1000, source: "profile", over_by: 0, over_budget_accepted: false },
  issues: [],
  warnings: [],
};

/** Two people can have the same dish. Each copy belongs to whoever picked it. */
export const sharedCart: Cart = {
  ...cart,
  items: [line(1), { ...line(2), for: "Asha" }, { ...lemonRice, for: "Asha" }],
  total: 1258,
};

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

export const quote = (quantity: number, stage: 1 | 2): Quote => ({
  confirmation_id: "cnf_gallery",
  stage,
  expires_at: inMinutes(10),
  expires_in_seconds: 600,
  restaurant,
  items: [line(quantity)],
  total: 343 * quantity,
  eta_minutes: 30,
  deliver_to: { city: "Bengaluru", address: "14, 6th Main, Indiranagar" },
  reconfirmation_required: 343 * quantity > 2000,
  reconfirm_reasons: 343 * quantity > 2000 ? ["ABOVE_2000"] : [],
  warnings: [],
});

export const order = (status: Order["status"]): Order => {
  const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
  const reached = (steps as readonly string[]).indexOf(status);
  return {
    order_id: "ord_gallery",
    status,
    restaurant_id: "R001",
    restaurant_name: restaurant.name,
    items: [line(5)],
    total: 1715,
    deliver_to: { city: "Bengaluru", address: "14, 6th Main, Indiranagar" },
    placed_at: inMinutes(-1),
    eta_minutes: 30,
    timeline:
      status === "CANCELLED"
        ? [
            { status: "PLACED", at: inMinutes(-1), reached: true },
            { status: "CANCELLED", at: inMinutes(0), reached: true },
          ]
        : steps.map((step, i) => ({ status: step, at: inMinutes(i - 1), reached: i <= reached })),
    next_status: null,
    next_status_in_seconds: null,
    cancellable: status === "PLACED" || status === "ACCEPTED",
    simulated: true,
  };
};
