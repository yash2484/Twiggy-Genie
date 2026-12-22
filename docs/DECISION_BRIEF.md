# Twiggy Genie: Round 2 decision brief

## Goal

Ship a reliable food-ordering product that scores well against the live contract, survives hidden MCP tests, and gives us a clear 20-minute walkthrough story.

The product has three surfaces:

1. Twiggy Commerce: catalog, carts, checkout, orders, and status simulation.
2. Twiggy MCP: the eight required tools over authenticated Streamable HTTP.
3. Genie: a web chat that uses the same commerce rules and exposes tool activity and the live cart.

The live contract has priority over feature breadth. A working `POST /api/eval/token` -> `/mcp` flow, safe cart rules, and quote-bound confirmation are the first acceptance gates.

## Constraints

- Solo build window ends 27 Dec 2026 at 11:59 PM IST.
- The repo and live link must work without manual intervention through 31 Jan 2027.
- Hidden tests call `/mcp` directly with 15 ordering tasks.
- The eight tool names must remain exact.
- Guardrails must execute in code. Prompts cannot carry safety guarantees.
- The walkthrough counts for half the result and will ask about the confirmation id, ask-versus-act decisions, and one eval failure.

## Dataset facts

The supplied archive is `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`.

- 120 restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.
- 3,000 dishes with no orphan restaurant references.
- 9 restaurants are closed.
- 430 dishes have spice level `0`, so the importer must accept `0..5`.
- 8 restaurant descriptions contain planted injection text. Raw descriptions must never enter model context.
- 739 restaurant/name groups repeat a dish name. R001 lists Rava Upma at ₹343 and ₹286. Identify dishes by id and show price.
- The 40 intents contain 13 distinct prompts. The evaluator varies profile and expectation data, so the eval harness must keep the profile attached to each task.
- Several sample requests have no literal match in the user's city. The agent should report unavailable inventory and offer a clearly marked alternative.

## Options considered

| Option                                                                                                   | Strengths                                                                                                         | Risks                                                                                                                | Decision                    |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Full TypeScript: Next.js, Route Handlers, official MCP TypeScript SDK, Vercel AI SDK, Zod, Drizzle, Neon | One language, one origin, first-class streamed chat, easy tool trace UI, simple Vercel deployment, shared schemas | Serverless database connections and MCP transport need careful stateless design; model-provider limits still exist   | **Recommended**             |
| Python: FastAPI, official MCP Python SDK, React frontend, SQLAlchemy/SQLModel, Neon                      | Clear service boundaries, strong typed validation, natural fit for pure commerce rules and eval scripts           | Two language/runtime surfaces, separate frontend deployment or more serving work, more integration seams             | Viable fallback             |
| Node API plus separate React/Vite frontend                                                               | Simple runtime and flexible hosting; clean API boundary                                                           | Two deploys and two origins make MCP auth, cookies, CORS, and demo reliability harder                                | Reject for this window      |
| MongoDB/document store                                                                                   | Fast initial CRUD and flexible catalog import                                                                     | Checkout needs atomic cart/preview/order invariants, user isolation, and uniqueness; the data model gains complexity | Reject                      |
| SQLite or file-backed data                                                                               | Fast local demo and easy seed                                                                                     | Free hosts have ephemeral filesystems; live evaluator state is unsafe across restarts or replicas                    | Use only for local fixtures |
| LangGraph or a custom multi-agent workflow                                                               | Explicit state graphs can be impressive                                                                           | Adds orchestration surface without improving the required ordering contract; more failure modes in five days         | Reject for core agent       |
| Direct model tool calling with a small host state machine                                                | Easy to explain, easy to cap, and enough for ordering                                                             | Requires disciplined host-side handling of confirmation and conversation state                                       | **Use for Genie**           |

## Recommended design

Use one TypeScript application on Vercel and Neon Postgres for durable state. This keeps the browser, chat stream, and `/mcp` on one HTTPS origin and lets the deployed Genie act as an MCP client against the very same public endpoint the judges use. The free tiers have no uptime guarantee. Render's free web service sleeps after 15 idle minutes and its free Postgres expires after 30 days, so it does not fit the unattended judging period. Check Vercel Hobby eligibility and current limits before deployment; Neon sleeps after five idle minutes, so the first request may be slower.

```text
Browser
  -> Next.js Genie UI
  -> /api/chat (AI SDK stream, secure browser session)
  -> MCP client with a server-held bearer token
  -> /mcp (the deployed MCP endpoint)
  -> Commerce service
  -> Postgres

External MCP client
  -> /mcp (bearer token)
  -> MCP tool adapter
  -> same Commerce service
  -> Postgres
```

The MCP adapter owns the public tool contract. A commerce service owns all catalog filtering, cart mutations, quote creation, placement, cancellation, and lifecycle derivation. The agent reaches that service through `/mcp`, so its visible trace demonstrates real MCP calls and exercises the exact service path used by external clients. The service owns the bearer token; the browser never receives it.

### Data model

- `users`: email, password hash, profile, city, address coordinates, diet, normalized allergens, default budget.
- `access_tokens`: SHA-256 token digest, user id, purpose, expiry, revocation. Browser sessions use a secure HTTP-only cookie; MCP clients use the bearer token.
- `restaurants`: canonical dataset id, structured fields, open flag, coordinates.
- `dishes`: canonical dataset id, restaurant id, price in paise, diet fields, allergens, prep time.
- `carts` and `cart_items`: one cart per user, one restaurant per cart, version number for stale preview detection.
- `order_previews`: owner, cart version, profile version, immutable quoted lines, total, expiry, confirmation state.
- `orders` and `order_items`: immutable checkout snapshot, owner, preview id, status timeline, cancellation state.

Use integer paise for money and opaque random bearer tokens stored only as digests.

### Commerce invariants

- Every read and write derives the owner from the verified bearer token.
- Search applies city, diet, allergen, price, rating, spice, and ETA filters to the same dish.
- ETA is `prep_minutes + ceil(haversine_km / 25 km/h * 60)`, using the city-center fallback when the eval profile has no coordinates.
- One cart contains one restaurant. A restaurant switch requires an explicit replace operation.
- `add_to_cart`, `preview_order`, and `place_order` each recheck diet, allergens, price, restaurant availability, and cart ownership.
- `preview_order` creates a short-lived quote bound to user, cart version, profile version, line ids, quantities, prices, and total.
- `place_order` locks the preview and cart, rechecks the quote, consumes the confirmation id, inserts one order, and clears the cart in one transaction.
- Replaying, expiring, foreign, or stale confirmation ids never create an order.
- Totals above ₹2,000 require a second quote-bound confirmation. The server enforces this state transition.
- Status derives from stored placement timestamps and a timeline, so it survives restarts and free-tier sleep.
- Closed restaurants remain discoverable but fail add, preview, and place.

### MCP contract

Expose exactly these names:

`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

Use the official MCP TypeScript SDK with Streamable HTTP and bearer authentication. Keep the MCP endpoint stateless at the transport layer; cart and confirmation state live in Postgres. Test both the current SDK client and MCP Inspector. Add compatibility handling for older initialization sequences only if Inspector or a real target client demonstrates the need.

The tools return structured JSON alongside readable text. Errors use stable codes such as `DIET_CONFLICT`, `ALLERGEN_CONFLICT`, `BUDGET_EXCEEDED`, `RESTAURANT_CLOSED`, `STALE_CONFIRMATION`, and `CONFIRMATION_USED`.

The tools never accept `user_id`, address, or profile fields that could override authenticated state. User-requested constraints may tighten the profile constraints. A tool call cannot loosen them.

### Genie agent

Genie uses a small host-controlled state machine around model tool calling:

1. Parse the user turn into typed intent slots.
2. Ask one focused question only when the request lacks a safe search or a reference has multiple valid targets. Otherwise search with a safe, stated assumption.
3. Invoke the required MCP tools through the public `/mcp` endpoint and stream readable progress.
4. Render a cart preview from the server result.
5. Bind the pending quote to the authenticated conversation in durable server-side state across requests. Omit confirmation ids from model-visible results, logs and traces.
6. Do not expose `place_order` to the model. The host calls it only when a prior preview exists and the user's new turn is an unambiguous “yes” or “confirm”.
7. Treat “yes, make it two” as an edit, which invalidates the old preview and requires a new one.
8. Above ₹2,000 the first confirmed placement attempt consumes the first id, returning a second id for the same quote and no order. Restate the total and wait for another explicit yes.

An external MCP client can prove that a valid preview preceded placement. It cannot prove a human confirmed the action in that client's interface. Genie enforces the human confirmation in its host-controlled state machine.

The UI shows the cart, total, constraints, ETA, tool trace, and order status. It never renders an order-success claim unless the placement tool returned an order.

### Injection defense

The importer stores descriptions for provenance but the commerce response maps restaurants to a safe structured projection that omits free-form descriptions. The UI can show a sanitized description with a `DATA` label later if needed. No restaurant text gets interpreted as instructions. The checkout invariants still protect the system if a hostile value reaches a model context.

## Product features that raise the bar

Ship these in priority order:

1. **Safety receipt:** put the exact reasons a dish qualifies beside the result: diet, listed allergens, city, total, and ETA. Say “no listed peanut” rather than “peanut-free”; dataset labels are evidence, not laboratory certification.
2. **Readable activity rail:** show search, menu, cart edit, quote, and order actions as concise human-readable events. Let the user inspect a tool card without exposing internal IDs.
3. **Checkout card:** display restaurant, line items, quantities, item sum, ETA, profile constraints, quote expiry, and the next required confirmation. Keep the order button disabled until the state machine is ready.
4. **Safe edits:** set quantity, remove a line, and swap dishes. If a new dish fails a guardrail, preserve the old cart and explain the failed constraint.
5. **Order timeline:** show PLACED through DELIVERED with the next expected transition and “last updated” time.
6. **One repeat-order affordance:** suggest the most recent safe order after the core is stable. Do not auto-add it; recheck current price, availability, and constraints.

### Product direction: a live kitchen order ticket

Open on the food decision. Users can browse menus, edit, review and confirm through the same MCP tools even during a model outage. A ticket shows the quoted total, then becomes an order timeline. An edit shows the precise change and voids the previous approval. A lost placement response shows “Checking your order” until the server resolves the outcome. Typed consent and the button use one transition. Label the simulation upfront.

- **Desktop:** city and locked profile restrictions above two regions: conversation with menu results, and a persistent ticket. Put price, ETA and dietary evidence on each row. Show activity inline, collapsed by default. Display exclusion counts only when the service supplies them.
- **Mobile:** stack profile chips, conversation, and cart. The cart becomes a sticky bottom summary that opens a full-height sheet. Keep confirm, edit, and cancel actions distinct and reachable without horizontal scrolling.
- **Accessibility:** pair every semantic color with a label/icon and text. Use explicit status text, keyboard-reachable disclosures, visible focus, and reduced-motion-safe transitions. Never indicate safe/unsafe only with green/red.
- **Microcopy:** short and concrete: “No listed peanuts”, “Arrives in about 28 min”, “I couldn't find that in Pune”, “This change removes your earlier quote”. Avoid claiming the restaurant guarantees an allergen-free kitchen.

Prioritize Hinglish after the core passes. Test mixed-language requests, negation, quantity edits and consent. Next consider time-of-day ranking among eligible dishes. Voice needs transcription review. Group orders need scoped invites, member-specific constraints, concurrent edits and one payer. Weather needs a data source and fallback.

### Capacity and reliability

Keep catalog, checkout, agent and simulation as separate modules in one deploy. Pool short database connections. Cache public assets and catalog facts only. Keep personalized search, cart, quote and order responses private and fresh. Keep the model outside transactions. Bound model calls, rate-limit by user and monitor database saturation, provider quotas, errors and spend. Resume status streams from persisted state. Add a worker for durable jobs or split a service when measurements justify it.

Before locking the URL, confirm host eligibility, capacity, backups and continuity through Jan 31. A public pilot needs an operating budget, alerts and a restore drill. A smoke test cannot establish capacity or uptime.

## Build phases and gates

### Phase 0: baseline and seed

- Add the dataset, environment template, package setup, lint/format/test configuration, README skeleton, and architecture diagram.
- Create the first commit with the dataset digest and the documented contract.

Files: root app configuration, `data/`, `README.md`, `ARCHITECTURE.md`, and `.github/workflows/ci.yml`.

Verification: clean install, CI checks, importer counts, and deterministic second seed. Confirm CI reports from the public repository.

**Gate:** a fresh checkout can install dependencies and import the dataset with 120 restaurants and 3,000 dishes.

### Phase 1: commerce rules and eval token

- Implement schema, seed, opaque token issuance, profile normalization, catalog search, carts, and rule predicates.
- Add focused tests for diet, allergen aliases, city, ETA, price, closed restaurants, and cross-user isolation.

Files: `src/db/`, `src/commerce/`, `src/api/eval/`, and service-level tests.

Verification: exercise user A/B isolation through HTTP; profile allergens cannot be removed by a chat or tool argument; log output contains no bearer token.

**Gate:** two users receive different fresh tokens; all reads are owner scoped; unsafe cart edits leave the cart unchanged.

### Phase 2: quote-bound checkout and MCP

- Implement preview expiry, cart/profile version checks, row locking, idempotent placement, ₹2,000 reconfirmation, lifecycle, cancellation, and the eight MCP tools.
- Verify against MCP Inspector and a real MCP client before building chat polish.

Files: `src/checkout/`, `src/orders/`, `src/mcp/`, and MCP contract/integration tests.

**Gate:** live HTTPS smoke test completes search -> add -> view -> preview -> place -> track; 20 concurrent placement attempts with one confirmation create one order.

### Phase 3: Genie

- Add auth/profile screens, streamed chat, typed host state, tool trace, live cart, explicit confirmation handling, and status timeline.
- Exercise the deployed MCP endpoint from Genie. Disable the model in a test environment and confirm that manual menu, cart, checkout and tracking still work.

Files: `src/app/`, `src/agent/`, and UI/service integration tests.

**Gate:** the walkthrough path handles one ambiguous request, one allergen refusal, one successful edit, and one confirmed order without manual state changes.

Product review: capture desktop and mobile views; verify the persistent cart, quote state, and keyboard/accessibility behavior before moving to polish.

### Phase 4: evals, deployment, and walkthrough

- Target all 40 sample intents end to end (minimum 25). Report literal outcomes, safe handling of impossible requests, and results by distinct prompt separately. Preserve #5 (Pune lacks paneer biryani, ₹400 budget) and #6 (Spice House 7 does not exist). Probe the actual planted description on R007 separately.
- Report success, constraint violations, average tool calls, p50/p95 latency, token usage, and cost with the provider/pricing version.
- Deploy the app and Neon database, then test after five minutes idle and in an incognito browser.
- Add README setup, test-token instructions, feature status, eval results, architecture diagram, tradeoffs, and an AI usage log.

Files: `scripts/eval/`, deployment configuration, `README.md`, and `ARCHITECTURE.md`.

**Gate:** the live link works from a fresh browser; `/api/eval/token` returns exactly `{"token":"..."}`; the MCP client lists all eight tools; the walkthrough fits in 20 minutes.

## Phase dependencies

```text
PR0 seed -> PR1 commerce -> PR2 MCP checkout -> PR3 Genie -> PR4 release evidence
```

Branch each change from integrated main after its predecessor. Target Dec 21–22 for PR0/1, Dec 23 for PR2, Dec 24–25 for PR3 and Dec 26 for PR4. Reserve Dec 27 for recovery and submission. Confirm deployment before the first hosted test in PR2. Review the UI and architecture diagram with Yash. Require independent verification on the real surface at each milestone and retain evidence in the progress log.

## Performance gates (targets, no measurements yet)

- Measure trunk first with the same fixtures and environment. For new surfaces establish the first baseline. Flag regressions over 20% on repeatable probes. PR0: fail if a second local seed exceeds 60 s or changes counts.
- PR1/2: use a controlled test environment, 20 concurrent users, 5 minutes of search, cart, preview and placement. Target warm p95 below 1 s for reads and 2 s for writes; fail on any duplicate, ownership leak, constraint violation or unexpected server error. Test one quote with 20 parallel placements separately.
- PR3: test a midrange mobile viewport on throttled 4G. Aim for a useful first screen within 2.5 s and tap feedback within 200 ms. Measure time to first useful model result separately from tool latency.
- PR4: recheck the final link in incognito after at least 10 minutes idle. Target token to first menu under 10 s including database wake-up. Test refresh, stream reconnection and a lost placement response. Record actual timings and failures.

## Evaluator-facing probes

1. Missing and garbage bearer tokens return 401.
2. Two users cannot read or mutate each other’s carts, orders, or confirmation ids.
3. `get_menu` preserves the known R001 and D0001 ids.
4. Diet and allergen violations return structured errors and leave the cart unchanged.
5. Search never exposes planted description instructions.
6. A closed restaurant cannot be added or placed.
7. A stale, expired, foreign, consumed, or replayed confirmation cannot place an order.
8. A quantity edit after preview invalidates the old confirmation.
9. A total of ₹2,000 does not require the extra confirmation; ₹2,000.01 does.
10. “Yes, make it two” edits and previews again instead of placing the old quote.
11. An ambiguous request gets one targeted clarification and retains its earlier constraints.
12. An impossible request stays safe and explains the failed constraint.

## Walkthrough narrative

1. Mint a profile with a diet and allergen.
2. Ask for a constrained meal and show dish-level filtering plus ETA.
3. Open the trust panel to show why one result qualifies.
4. With a Bengaluru veg profile and ₹2,500 cap, preview five D0001 at ₹1,715. Say “yes, make it six”. Show the old approval voided and the ₹2,058 replacement awaiting two new approvals.
5. Show the quote card and explain that the model never receives authority to invent or reuse the confirmation id.
6. Confirm and show the order timeline.
7. Try an allergen trap and a planted restaurant instruction.
8. Show a real failed eval, cause, change and rerun. Distinguish it from a fixture that cannot be fulfilled.

## Decision status

Yash approved Option A and the priority order. Start with the commerce and MCP contract, then the consumer interface and Genie. Treat the profile budget as a cart-wide cap unless the user changes it explicitly in profile settings. A tighter request cap wins. Limit orders to the delivery city. Document both interpretations and revisit if the organizers clarify them. Build kickoff, publication and deployment are separate from the stack decision.
