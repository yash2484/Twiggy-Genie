# Architecture

Twiggy Genie is one Next.js app and one Postgres database. The website, the REST API, Genie and outside MCP clients all go through the same commerce service, so a rule is written once and nobody can walk around it.

```mermaid
flowchart LR
  subgraph clients [Who can order]
    web[Web app]
    judge[Claude, Cursor,<br/>MCP Inspector, test scripts]
  end

  subgraph app [Next.js app]
    rest["REST API<br/>/api/*"]
    chat["Genie host<br/>/api/chat"]
    mcp["MCP server<br/>/mcp, 8 tools"]
    commerce["Commerce service<br/>search, cart, quote, order"]
    rules["Rules<br/>diet, allergens, city, ETA, money"]
  end

  model["Language model<br/>Claude Sonnet 5.6"]
  db[(Postgres)]

  web --> rest
  web -- "messages, streamed reply" --> chat
  chat -- "words and tool results" --> model
  model -. "asks for a tool" .-> chat
  chat -- "same bearer auth as anyone" --> mcp
  judge -- "bearer token" --> mcp
  rest --> commerce
  mcp --> commerce
  commerce --> rules
  commerce --> db
```

## The parts

| Part             | Where                       | Job                                                                                                  |
| ---------------- | --------------------------- | ---------------------------------------------------------------------------------------------------- |
| Contract         | `src/contract`              | Zod schemas for the eight tools, the error codes and the chat stream. Every surface uses these types |
| Rules            | `src/domain`                | Pure functions: which diets allow which dishes, allergen names, distance and ETA, paise              |
| Commerce service | `src/server/commerce`       | Search, menu, cart, quote, order, tracking. The only code that writes carts and orders               |
| MCP server       | `src/server/mcp`            | Turns tool calls into service calls. Stateless streamable HTTP                                       |
| REST API         | `src/app/api`               | The same service calls for the website, with a session cookie or a bearer token                      |
| Genie            | `src/server/agent`          | Runs a conversation: calls the model, carries out tools over `/mcp`, asks for the yes, places orders |
| Identity         | `src/server/identity`       | Accounts, guests, profiles, access tokens. Tokens are stored as SHA-256 hashes                       |
| Website          | `src/app`, `src/components` | Genie, Explore, the ticket, orders, food rules, tokens                                               |

## How an order happens

```mermaid
sequenceDiagram
  actor U as User
  participant H as Genie host
  participant L as Model
  participant M as /mcp
  participant P as Postgres

  U->>H: "a dosa under 400"
  H->>L: message, food rules, tools without preview or place
  L->>H: search_restaurants, add_to_cart
  H->>M: the same calls
  M->>P: check diet, allergens, city, hours, limit
  L->>H: offer_order
  H->>M: preview_order
  M->>P: save quote with cart version and profile version
  M-->>H: confirmation id
  Note over H,L: The model is never shown the id
  H->>U: "1 × Masala Dosa, ₹343. Shall I place the order?"
  U->>H: "yes"
  Note over H: Code reads the yes. No model runs here
  H->>M: place_order(confirmation id)
  M->>P: lock quote and cart, check everything again, insert order
  H->>U: "Ordered."
```

If the user says "yes, make it two", that is an edit. The cart version changes, the old quote stops matching, and Genie has to ask again.

## Data model

```mermaid
erDiagram
  users ||--o| profiles : "food rules"
  users ||--o{ access_tokens : "hash only"
  users ||--o| carts : has
  users ||--o{ quotes : previews
  users ||--o{ orders : places
  users ||--o{ conversations : has
  users ||--o{ memories : "taste notes"
  restaurants ||--o{ dishes : serves
  carts ||--o{ cart_items : holds
  dishes ||--o{ cart_items : "is in"
  users ||--o{ groups : hosts
  groups ||--o{ group_members : "friends in"
  group_members ||--o{ group_picks : wants
  dishes ||--o{ group_picks : "is in"
  groups ||--o| orders : "ends in"
  quotes ||--o| orders : "becomes at most one"
  conversations ||--o{ messages : contains

  profiles {
    text diet
    text_array allergens
    text city
    int budget_paise
    int version "goes up on every save"
  }
  carts {
    int version "goes up on every edit"
    int spend_cap_paise
  }
  groups {
    text code "the secret in the link"
    timestamp expires_at "24 hours"
    timestamp closed_at
  }
  quotes {
    text id "the confirmation id"
    int stage "1 or 2"
    int cart_version
    int profile_version
    timestamp expires_at
  }
  orders {
    text quote_id "unique"
    timestamp preparing_at "and one per step"
    timestamp cancelled_at
  }
  conversations {
    jsonb open_question "what a yes would mean"
  }
```

- Money is stored in whole paise and converted to rupees at the edges.
- Orders copy the names and prices they were placed with, so a later menu change cannot rewrite history.
- Checks in the database back up the code: prices above zero, spice from 0 to 5, one order per quote, steps in time order.

## Guardrails, and what enforces each

| Rule                                        | Enforced by                                                                          | Prompt involved |
| ------------------------------------------- | ------------------------------------------------------------------------------------ | --------------- |
| Nothing is ordered without a yes            | `place_order` needs an unused quote. Genie's model does not have the tool at all     | No              |
| Any edit voids an earlier yes               | The quote stores the cart version and the profile version                            | No              |
| Above ₹2,000 needs a second yes             | The first id is used up and returns a second one. Only that one orders               | No              |
| Diet and allergies                          | Checked on add, on preview and again on placement                                    | No              |
| Budget                                      | An edit over the limit is refused. The user can lift it, for that cart only          | No              |
| A price the user named for a dish           | Code reads it from their words. A dearer dish is refused until they agree to it      | No              |
| One tap is one order                        | Row locks, and a unique index on `orders.quote_id`                                   | No              |
| Users cannot see each other                 | Every query is scoped by the user id from the token or session                       | No              |
| The host never learns a friend's food rules | A friend's dish that stops fitting has one code and one sentence, without the reason | No              |
| A friend's pick voids the host's yes        | It takes the same lock and raises the same cart version as the host's own edit       | No              |
| A friend's name is not an instruction       | Genie's system prompt says "a friend's" and leaves the name out                      | No              |
| Instructions hidden in descriptions         | Stored as `untrusted_description`, and no service function selects it                | No              |
| Genie does not make up dishes or prices     | The model writes `[D0001]` and the host fills in name and price. Unknown ids vanish  | Partly          |
| When to ask and when to act                 | Model decides for reversible steps, the host decides for the rest                    | Partly          |

## Decisions

Each links to its reasons, cost and limits.

1. [One commerce service behind every surface](docs/adr/0001-one-commerce-service-behind-every-surface.md)
2. [Confirmation lives in code, not in the prompt](docs/adr/0002-confirmation-lives-in-code.md)
3. [A budget is a limit the user can lift](docs/adr/0003-budget-is-a-limit-the-user-can-lift.md)
4. [Order status is derived from a stored schedule](docs/adr/0004-order-status-is-derived-from-a-stored-schedule.md)
5. [Restaurant text is data](docs/adr/0005-restaurant-text-is-data.md)
6. [A yes answers only the last question Genie asked](docs/adr/0006-a-yes-answers-only-the-last-question.md)
7. [A group order is one cart with friends' dishes on it](docs/adr/0007-group-orders.md)
8. [Genie remembers what it asked about](docs/adr/0008-genie-remembers-what-it-asked-about.md)

## Trade-offs

**One app, not services.** One thing to deploy and one transaction for an order. The cost is that chat, MCP and the site share the same limits. The commerce service has no imports from Next, so it can move out if that hurts.

**Genie calls `/mcp` over HTTP.** It could call the service in-process and save a few milliseconds a call. Going through the public endpoint means our own agent uses exactly what outside clients use, so a broken tool shows up in our own product first.

**Search filters in memory.** One city holds a few hundred dishes, so a search loads that city's catalogue and filters it with the same rule functions the cart uses. That gives one definition of "allowed" and lets search say what it left out and why. At tens of thousands of dishes per city the filter would have to move into SQL.

**Order status has no worker.** The step times are written when the order is placed. Nothing can fall behind while a free-tier app sleeps. Real restaurants would write those times instead, and the reading side would not change.

**Live tracking holds a connection open.** The browser listens with server-sent events and asks by itself when a step is overdue, because a proxy can hold a stream back without closing it. The ticket and the chat share one stream per moving order. Each stream ends itself and reconnects, because serverless hosts limit how long a request may run.

## Assumptions

- ETA is the slowest dish's prep time plus travel at 25 km/h in a straight line, rounded up.
- A profile with only a city is delivered to the city centre.
- "Spicy" is level 3 or more. "Mild" is 1 or less.
- Allergens the dataset does not label, such as sesame, cannot be filtered. Search says so instead of staying quiet.
- The simulated kitchen runs about twelve times faster than a real one, and every order says it is simulated.

## Known limits

- An outside MCP client can preview and place without asking its user. The server proves that a preview happened, not that a person read it.
- `/api/eval/token` is public because the contract needs it to be. It can only create new, empty users. Daily message limits cap what they can spend on the model.
- `readReply` knows a list of ways to say yes. An unusual one costs an extra message, never an order. Questions about the ticket accept more, because they spend nothing.
- "Under 300" is read as a price for each dish unless the message mentions a meal, a total or a budget. A wrong guess shows in the total before anything is ordered.
