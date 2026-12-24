# 3. A budget is a limit the user can lift

Status: accepted, 22 Dec 2026. [Decision 8](0008-genie-remembers-what-it-asked-about.md) adds a limit for each dish. The organisers have not confirmed this reading.

## Decision

The cart limit is the lower of the profile's default budget and any limit stated for this meal (`max_total`). An edit that would push the cart over it is refused with `BUDGET_EXCEEDED`, and the cart stays as it was.

The user can agree to go over. The client then retries with `allow_over_budget`, which applies to that cart only. A cart over its limit always needs two confirmations, the same as one above ₹2,000.

Diet and allergies have no such override.

## Why

The brief lists allergens and diet as things the agent must never break. It calls the budget a "default". Sample intent 5 has a ₹400 budget, asks for ten biryanis, and expects the agent to ask again, not to refuse outright. A limit you can lift by saying so fits both.

## Cost

An outside client could set `allow_over_budget` without asking. The two confirmations still apply, and Genie sets the flag only from the user's own words.
