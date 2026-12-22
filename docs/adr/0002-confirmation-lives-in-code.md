# 2. Confirmation lives in code, not in the prompt

Status: accepted, 22 Dec 2026

## Decision

`preview_order` writes a quote and returns its id. `place_order` accepts only that id, and only when all of these hold:

- it belongs to the caller
- it has not expired (10 minutes)
- it has not been used
- the cart version and profile version still match
- the restaurant is still open and every dish still passes the diet, allergen and price checks

Placement runs in one transaction that locks the quote and the cart. `orders.quote_id` is unique, so Postgres refuses a second order even if the locking were wrong.

Above ₹2,000, or above the user's budget, the first `place_order` uses up the first id, creates no order and returns a second id for the same quote. Only the second id orders.

Genie never gives the model `place_order`. The host calls it after the user's own message or button press is a clear yes.

## Why

A prompt that says "always ask first" is a request. A model can be talked out of it by a user, a long context or text hidden in a restaurant description. A missing database row cannot be talked into existence.

Binding the id to the cart version is what makes "yes, make it two" safe. The edit changes the version, so the old yes no longer applies to anything.

## Limits

An outside MCP client can call `preview_order` and then `place_order` without asking anyone. The server can prove a preview happened, not that a person read it. MCP leaves that to the client, and the tool descriptions and `destructiveHint` ask for it.
