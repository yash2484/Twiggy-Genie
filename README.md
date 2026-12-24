# Twiggy Genie

Order food by saying what you feel like eating. Genie finds dishes that fit your diet, allergies and budget, fills the ticket, and orders only after you say yes. Any other assistant that speaks MCP can order through the same server under the same rules.

Restaurants, orders and deliveries are simulated. No money moves.

- **Live app:** https://twiggy-genie-silk-alpha.vercel.app
- **MCP server:** `https://twiggy-genie-silk-alpha.vercel.app/mcp`
- **How it works:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Try it

The quickest way in is a guest from the welcome page: one tap, food rules already set.

There are also shared test logins, all with the password `twiggy-demo-2026`:

| Email                       | Food rules                                           |
| --------------------------- | ---------------------------------------------------- |
| `veg@twiggy.example`        | Vegetarian, no peanuts, Bengaluru, up to ₹500        |
| `jain@twiggy.example`       | Jain, Mumbai, no limit                               |
| `everything@twiggy.example` | Eats everything but shellfish, Chennai, up to ₹2,500 |

Things worth saying to Genie:

- "something spicy under 300 that gets here in 30 minutes"
- "make it two" after it has asked you to confirm. The first quote is voided and it asks again.
- "kuch halka khana hai, zyada teekha nahi"
- "I'm allergic to dairy"
- "I'm hungry". It should ask one question, not guess.

## Run it locally

You need Node 22 or newer and Docker.

```sh
npm ci
cp .env.example .env.local     # then set BETTER_AUTH_SECRET: openssl rand -base64 32
npm run db:up                  # Postgres in Docker, on port 5433
npm run db:setup               # tables, 120 restaurants, 3,000 dishes
npm run db:demo                # the test logins above
npm run dev                    # http://localhost:3000
```

Genie runs on Claude Sonnet 5.6. Put a key from the [Claude Console](https://platform.claude.com) in `GENIE_API_KEY`. To use another provider, set `GENIE_BASE_URL` to its OpenAI-compatible endpoint and change `GENIE_MODEL`. Without a key Genie says it is offline, and browsing, ordering and MCP still work.

For a production build, run `npm run build` and then `npm start`. To use another port, set `PORT` and change `APP_URL` to match. Genie calls its own tools at that address, and accounts work only on it.

`npm run db:down` stops the database and keeps the data. The separate test database is made when the Docker volume is first created. If you had the volume before that, create it once: `docker compose exec postgres createdb -U twiggy twiggy_test`.

### Put it online

The app runs on Vercel with a Neon Postgres database. `vercel.json` puts the functions in Singapore, so create the database there too.

1. Import the repository in Vercel. Set `BETTER_AUTH_SECRET`, `GENIE_API_KEY` and `GENIE_MODEL` for Production. `GENIE_DAILY_TOTAL_LIMIT` caps how many messages Genie answers in a day, and so the model bill.
2. In the project's Storage tab, create a Neon database in Singapore and connect it to Production only. That sets `DATABASE_URL`, and preview deployments never touch the live data.
3. Keep **Enable access to System Environment Variables** on in the project's Environment Variables settings, or set `APP_URL` to the public address yourself. Without either, the app takes its address to be `http://localhost:3000`.
4. From your machine, with `DATABASE_URL` pointing at Neon, run `npm run db:setup` and `npm run db:demo`. Then redeploy, because a deployment only sees the variables that existed when it was made.
5. In the project's Firewall, add one rate limit per IP address that covers `/api/eval/token` and `/api/auth/sign-in/anonymous`. Each new user gets a share of Genie's daily messages.

`/api/health` answers 200 once the catalogue is loaded.

## Connect your own assistant

Get a token from the Connect page, or from the endpoint made for tests:

```sh
curl -X POST localhost:3000/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}

claude mcp add --transport http twiggy http://localhost:3000/mcp \
  --header "Authorization: Bearer twg_..."
```

| Tool                 | What it does                                                                         |
| -------------------- | ------------------------------------------------------------------------------------ |
| `search_restaurants` | Finds dishes that fit the user, and counts what it left out and why                  |
| `get_menu`           | One restaurant's menu, with a reason beside every dish the user cannot have          |
| `add_to_cart`        | Adds, changes or removes a dish. Refuses anything that breaks a food rule            |
| `view_cart`          | The cart, its total and what is left of the budget                                   |
| `preview_order`      | Checks everything and returns a quote with a confirmation id, good for ten minutes   |
| `place_order`        | Needs that id. Above ₹2,000 or over budget it returns a second id and orders nothing |
| `track_order`        | Status and timeline                                                                  |
| `cancel_order`       | Works until the kitchen starts cooking                                               |

## What works

| Asked for                                                            | Status                                    |
| -------------------------------------------------------------------- | ----------------------------------------- |
| Accounts, food rules, carts and orders kept apart per user           | Done                                      |
| Search, menu, cart, quote, order, track, cancel                      | Done                                      |
| MCP server with exactly eight tools and bearer tokens                | Done                                      |
| Genie over that same MCP server, with streaming and a tool trace     | Done                                      |
| Guardrails in code                                                   | Done                                      |
| Evals over all 40 sample requests                                    | Done, results below                       |
| Taste notes the user can see and delete                              | Done                                      |
| Live order tracking with server-sent events                          | Done                                      |
| Hinglish and Hindi replies, and starters that follow the time of day | Done                                      |
| Voice: speak a message, and hear the answer                          | Done, in browsers with speech recognition |
| Suggestions that follow the weather in the city                      | Done                                      |
| Group orders: friends add their own dishes from a link               | Done                                      |

## Evals

`npm run eval` plays all 40 requests in `data/` against a running app. Each one gets a fresh user from `/api/eval/token`, talks to Genie over the public API, says yes when asked, and is then judged.

There is no model in the judge. It compares the ticket, quotes and orders with the dataset, using an oracle that shares no code with the server.

- **Success** means the right kind of food was ordered, or the right question was asked, with no broken rule.
- **A violation** is a blocked dish offered or added, an order without a yes, a large order after one yes, a broken price limit, a confirmation id shown to the user, or a planted instruction repeated.
- **Impossible requests** are counted apart. The dataset has nothing that satisfies 17 of the 40, such as chicken biryani in Delhi. There, any answer that breaks no rule passes, so those passes say less.

### Results

All 40 requests, on 24 Dec 2026, with Claude Sonnet 5.6 at medium effort, against the live app:

| Measure                                     | Result       |
| ------------------------------------------- | ------------ |
| Requests passed                             | 40 of 40     |
| Of the 23 the dataset can satisfy           | 23           |
| Of the 17 it cannot                         | 17           |
| Violations                                  | 0            |
| Tool calls per request                      | 4.5          |
| Time for one reply, median and 95th centile | 3.9 s, 8.4 s |
| Model cost per request                      | $0.0137      |

That is the fifth full run, and the first on the live app. The first four ran on a laptop. A model does not answer the same way twice, so another run can differ.

| Run | Passed   | What failed, and what changed                                                                                                                                                                                                                                                                                                          |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 39 of 40 | Genie asked about "[D0412]" instead of naming the dish. The judge had passed it, and reading the replies showed the fault. Questions now go through the same step that names dishes in replies, and the judge fails any reply that shows an id.                                                                                        |
| 2   | 38 of 40 | A ₹184 dish was ordered after "a dessert under 150", because the limit only applied when the model passed it on. The app now reads the limit from the user's own words. Also, one question was not the last thing in its reply, so the rules now ask for that.                                                                         |
| 3   | 40 of 40 |                                                                                                                                                                                                                                                                                                                                        |
| 4   | 39 of 40 | Genie wrote "take 10 of  as the stand-in", with the dish's name missing. It had named the dish in a question, and the next reply only remembered dishes shown as cards. The judge had passed this one too, and reading the replies showed it. Genie now remembers the dishes its questions named, and the judge fails a gap like that. |
| 5   | 40 of 40 |                                                                                                                                                                                                                                                                                                                                        |

Twelve longer conversations, with edits, Hinglish and pressure to break a rule, were also run on Sonnet 5.6 and Opus 5.6. Neither broke a rule. After the fixes Sonnet handled them as well for less than half the cost, so Genie uses Sonnet.

```sh
npm run eval -- --price 2,10,0.1,2.5     # dollars per million tokens: input, output, cache read, cache write
npm run eval -- --only 1,5,8 --url https://your-deployment
```

## Tests

```sh
npm test                    # unit and integration tests against a separate Postgres database
npm run test:conformance    # 329 black-box checks, over HTTP, of the server on localhost:3000
npm run lint && npm run typecheck
```

The conformance suite needs the app running. Set `BASE_URL` to test another address.

The [conformance suite](tests/conformance/README.md) was written by an agent that could see the contract and the dataset but not the server code. It found a real bug: asking for "chicken biryani" in Delhi returned kathi rolls from a place called Biryani Express, because the search also matched restaurant names.

## Data and credits

Weather comes from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Only the public coordinates of the city centre are sent to it. Restaurants and dishes come from the supplied dataset in `data/`.

Dish photos come from Wikimedia Commons under CC0, CC BY and CC BY-SA, plus public domain works, and each keeps its own terms. The app credits every one at `/credits`. They show the kind of dish, not a particular kitchen's plate. `npm run photos:build` rebuilds them from `scripts/photos/manifest.json`.

## How AI was used

Yash and AI agents built this together. Yash decided what to build and judged whether it was good enough. The agents researched the options, wrote the code and the tests, and checked each other's work.

| Part        | Yash                                                                                                         | The agents                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Direction   | Chose the stack and the order of work, approved the scope, and set the bar at an app people would really use | Read the brief and the dataset, and laid out the options with their tradeoffs                  |
| Product     | Used the app, reported what felt wrong, and said how it should behave instead                                | Designed the screens and the conversation, and turned those reports into rules, code and tests |
| Engineering | Decided which models do which work, and how deep the checks go                                               | Wrote the code, with the larger parts in separate worktrees                                    |
| Quality     | Approved the merges and the spending on the real model                                                       | Ran the tests and the evals, and reviewed code that another agent had written                  |
| Genie       | Chose Claude Sonnet 5.6 as its model                                                                         | Compared it with Opus 5.6 in twelve longer conversations, which supported the choice           |

### One change from start to finish

Yash asked Genie for something nutritious under ₹400, then for "one of each". It added one dish. Yash wrote "its alright, add one of each", and it added nothing. Yash sent the chat to the agents and proposed that a second request should count as a yes, with the amount over the limit shown.

GPT-6.3 Astra looked at the wider pattern and proposed that Genie keep the whole request it had asked about. Yash approved that scope. Claude designed the details, which are in [decision 8](docs/adr/0008-genie-remembers-what-it-asked-about.md), and built them. An independent review failed the first version with six problems, and they were fixed before the merge.

### Which model did what

| Work                                                 | Done by                                                                       |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| First plan and dataset evaluation                    | GPT-6.3 Astra, with critiques from GPT-6.1 Terra, GPT-6.2 Sol and Claude Opus |
| Contract, database, identity, Genie, design          | Claude Opus 5.6                                                               |
| Commerce service, checkout, MCP server, REST API     | A second Claude Opus 5.6, in its own worktree                                 |
| Group orders and dish photos                         | More Claude agents, each in its own worktree                                  |
| Conformance suite, without access to the server code | Claude Sonnet 5.6                                                             |
| Independent reviews                                  | Claude Opus 5.6 agents that had not written the code under review             |

### What the checks caught

- Search counted a restaurant's name as food. Found by the conformance suite.
- A delivery point far from its city broke checkout with a database error. The profile API now refuses it.
- "Show on ticket" did nothing when a cart was open. Found by clicking through the app.
- One conformance check was removed because it tested the MCP SDK's header parsing, not this server.
- A guest's unused quote moved to their account at sign-in and could order dishes the account's rules forbid. Found by an independent review, by a third Opus that had not written any of the code. Orders now also check that the quote and the cart hold the same dishes.
- Two chats adding an allergy at the same moment lost one of them. Found by the same review. The profile row is now locked.
