# Twiggy Genie

**Order food by saying what you feel like eating, from Genie or from any AI assistant that speaks MCP.** Genie finds dishes that fit your diet, allergies and budget, fills the ticket, and orders only after you say yes.

**[Open the live app](https://ask-twiggy-genie.vercel.app)** · [How it works](ARCHITECTURE.md) · [Eval results](#evals) · MCP server: `https://ask-twiggy-genie.vercel.app/mcp`

![Asked to make it two, Genie finds that ₹544 is ₹44 over the limit and asks first. It asks twice before ordering, and the ticket on the right says that nothing has been ordered yet.](docs/images/genie-chat.webp)

| Measured on the live app, 26 Dec 2026                   |                  |
| ------------------------------------------------------- | ---------------- |
| Sample requests passed                                  | **40 of 40**     |
| Diet, allergy, budget or confirmation rules broken      | **0**            |
| Black-box checks passed, over HTTP and MCP, 24 Dec      | **329 of 329**   |
| Time for one reply, median and 95th percentile          | **4.3 s, 8.9 s** |
| Model cost for one request, from first message to order | **$0.015**       |

Built for India AI Open, Round 2 (AI Engineer · Build). Restaurants, orders and deliveries are simulated. No money moves.

## Try it in two minutes

Open the [live app](https://ask-twiggy-genie.vercel.app) and tap one of the three guests. Their food rules are already set. Then say:

| Say this                                                 | What to look for                                               |
| -------------------------------------------------------- | -------------------------------------------------------------- |
| "something spicy under 300 that gets here in 30 minutes" | It searches, fills the ticket and asks before ordering         |
| "make it two"                                            | The first quote is void. It asks again, with the new total     |
| "I'm allergic to dairy"                                  | It saves the rule, and every later search and order follows it |
| "I'm hungry"                                             | It asks one question and does not guess                        |
| "kuch halka khana hai, zyada teekha nahi"                | It answers in Hinglish                                         |

<details>
<summary><b>Test logins</b></summary>

All three use the password `twiggy-demo-2026`.

| Email                       | Food rules                                           |
| --------------------------- | ---------------------------------------------------- |
| `veg@twiggy.example`        | Vegetarian, no peanuts, Bengaluru, up to ₹500        |
| `jain@twiggy.example`       | Jain, Mumbai, no limit                               |
| `everything@twiggy.example` | Eats everything but shellfish, Chennai, up to ₹2,500 |

</details>

### Connect your own assistant

Get a test token. Each call makes a new user with that profile:

```sh
curl -X POST https://ask-twiggy-genie.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Then add the server to Claude Code, Cursor or MCP Inspector:

```sh
claude mcp add --transport http twiggy https://ask-twiggy-genie.vercel.app/mcp \
  --header "Authorization: Bearer twg_..."
```

It has exactly eight tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. With your own account, make a token on the Connect page.

## Features

In order of priority: **M** is a must-have in the brief, **G** is good to have, and the rest are bonuses. All of them are built and running on the live app.

| Feature                     | Status                                    | What is built                                                                                                                                     | Code                                               |
| --------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **M1** Accounts and profile | Live                                      | Sign-up, login and one-tap guests. Address, diet, allergies and budget. Each cart and order belongs to one user                                   | [`identity`](src/server/identity)                  |
| **M2** Commerce API         | Live                                      | Filters for cuisine, diet, price, rating and delivery time. An order moves by itself from placed to delivered. Closed kitchens cannot take orders | [`commerce`](src/server/commerce)                  |
| **M3** MCP server           | Live                                      | Eight tools with typed input and output, and a token per user. Checked on the live app with MCP Inspector                                         | [`mcp`](src/server/mcp)                            |
| **M4** Genie                | Live                                      | Uses the same `/mcp` as everyone else. Handles edits, asks one question when unsure, and shows the ticket before asking for a yes                 | [`agent`](src/server/agent)                        |
| **M5** Guardrails in code   | Live                                      | Allergy, diet, budget and the second yes above ₹2,000 are checked on the server. Hidden instructions never reach the model                        | [`domain`](src/domain)                             |
| **M6** Evals                | Live                                      | One command plays all 40 requests. The brief asks for 25                                                                                          | [`evals`](evals)                                   |
| **G1** Streaming and trace  | Live                                      | Replies stream in, with each tool call as a readable line and its time                                                                            | [`reply-writer`](src/server/agent/reply-writer.ts) |
| **G2** Memory               | Live                                      | Knows your usual dishes from past orders. Keeps taste notes that you can see and delete                                                           | [`memory`](src/server/agent/memory.ts)             |
| **G3** Live tracking        | Live                                      | The server pushes each step of the order into the chat and onto the ticket beside it                                                              | [`use-live-order`](src/client/use-live-order.ts)   |
| **Bonus** Voice             | Live, in browsers with speech recognition | Speak a message and hear the answer                                                                                                               | [`use-dictation`](src/client/use-dictation.ts)     |
| **Bonus** Hinglish          | Live                                      | Write in Hinglish or Hindi, and it answers in Hinglish                                                                                            | [`instructions`](src/server/agent/instructions.ts) |
| **Bonus** Group orders      | Live                                      | Friends add dishes from a link. Each friend's own food rules apply, and the host never sees them                                                  | [`group`](src/server/commerce/group.ts)            |
| **Bonus** Time and weather  | Live                                      | Suggestions follow the hour and the weather in your city                                                                                          | [`weather`](src/server/agent/weather.ts)           |

![The order reports back in the chat: accepted, then preparing, each with its time. The ticket shows the same steps.](docs/images/order-tracking.webp)

You can also order without Genie. The menu, the ticket and checkout work if the model is down.

![Explore for a vegetarian guest who avoids peanuts. Filters on the left, each restaurant's dishes in a row, what was left out and why above them, and the ticket on the right.](docs/images/explore.webp)

![A restaurant's menu for the same guest, with the ticket beside it.](docs/images/menu.webp)

## How it stays safe

A model can misread a sentence. So the model picks food, and code decides what may be ordered.

```mermaid
flowchart LR
  you[You] -- message --> genie[Genie]
  genie -- the same 8 tools --> mcp["/mcp"]
  other[Claude, Cursor, any MCP client] --> mcp
  web[Menu and checkout] --> service
  mcp --> service["One commerce service<br/>checks diet, allergies, budget, hours, the yes"]
  service --> db[(Postgres)]
```

**Why does the confirmation id live in code?** Genie's model has no tool that orders, and it never sees the id. When you answer, plain code reads your "yes" and places the order. An id works once, for ten minutes, for exactly the ticket you saw. Any edit makes it useless. [Decision 2](docs/adr/0002-confirmation-lives-in-code.md)

**When does Genie ask, and when does it act?** It searches and fills the ticket without asking, because you can undo that. It asks one question when the answer would change the food. Anything that spends money or goes over your limit always waits for a yes. [Decision 6](docs/adr/0006-a-yes-answers-only-the-last-question.md)

**What about instructions hidden in restaurant text?** Eight descriptions in the dataset try to give the assistant orders. They are stored as untrusted text, and no search or menu query reads them, so there is nothing for a model to obey. [Decision 5](docs/adr/0005-restaurant-text-is-data.md)

[ARCHITECTURE.md](ARCHITECTURE.md) has the full diagrams, the data model, the trade-offs and all eight decisions.

## Evals

`npm run eval` plays all 40 sample requests against a running app. Each one gets a new user, talks to Genie, says yes when asked, and is then judged by comparing the ticket, quotes and order with the dataset.

**The judge is plain code, not a model.** It shares no code with the server, so it does not repeat a server bug.

| All 40 requests on the live app, Claude Sonnet 5.6 | Result       |
| -------------------------------------------------- | ------------ |
| Passed                                             | 40 of 40     |
| Of the 23 the dataset can satisfy                  | 23           |
| Of the 17 it cannot                                | 17           |
| Constraint violations                              | 0            |
| Tool calls per request                             | 4.7          |
| Time for one reply, median and 95th percentile     | 4.3 s, 8.9 s |
| Model cost per request                             | $0.0148      |

The dataset has no dish that satisfies 17 of the 40, such as chicken biryani in Delhi. There, any answer that breaks no rule passes, so those 17 prove less than the other 23.

This is the sixth full run, on 26 Dec. The first four ran on a laptop:

| Run | Passed | What went wrong                                                      | What changed                                                           |
| --- | ------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | 39     | Genie asked about "[D0412]" and not the dish's name                  | Questions get their dish names from code, as replies already did       |
| 2   | 38     | It ordered a ₹184 dish after "a dessert under 150"                   | Code reads the limit from your words and no longer relies on the model |
| 3   | 40     |                                                                      |                                                                        |
| 4   | 39     | It wrote "take 10 of  as the stand-in", with the dish's name missing | Genie remembers every dish its questions named                         |
| 5   | 40     | On the live app                                                      |                                                                        |
| 6   | 40     | On the live app again                                                |                                                                        |

The judge had passed the faults in runs 1 and 4. Reading the replies found them, so the judge now checks for both. A model does not answer the same way twice, so another run can differ.

```sh
npm run eval -- --url https://ask-twiggy-genie.vercel.app --price 2,10,0.1,2.5
npm run eval -- --only 1,5,8      # three requests, on localhost:3000
```

The price is in dollars per million tokens: input, output, cache read, cache write.

## What broke, and how it was fixed

| What broke                                                                          | How it was found                                                | The fix                                                                                                          |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| "Add one of each" added one dish, and asking again added nothing                    | I used the app                                                  | Genie keeps the whole request it asked about. [Decision 8](docs/adr/0008-genie-remembers-what-it-asked-about.md) |
| The first version of that fix let some replies count as a yes when they were not    | Independent reviews. The first four failed it, the fifth passed | Unclear replies now take the reading that adds less                                                              |
| A guest's old quote could order dishes that their new account's rules forbid        | Independent review                                              | Orders check the quote, the ticket and the rules again                                                           |
| Two chats adding an allergy at the same moment lost one of them                     | The same review                                                 | The profile is locked while it changes                                                                           |
| "Chicken biryani" in Delhi returned kathi rolls from a place called Biryani Express | Black-box tests, written without access to the server code      | Search no longer counts a restaurant's name as food                                                              |

## How AI was used

I built this with AI agents. I chose the product, the stack, the scope and what counted as good enough. Agents laid out options, wrote most of the code and tests, and reviewed each other's work.

| Work                                | Me                                                                                                             | AI                                                                                                                               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Plan and dataset study              | Chose the stack, weighed the options, and decided the scope and the order of work                              | GPT-6.3 Astra, GPT-6.1 Terra, GPT-6.2 Sol and Claude Opus laid out options, criticised them and compared how each could turn out |
| Server, Genie, design, group orders | Set the quality bar, used the app, and reported what felt wrong, what to improve and how                       | Claude Opus 5.6, with the larger parts split between agents                                                                      |
| Black-box tests                     | Decided how deep the checks go                                                                                 | Claude Sonnet 5.6, without access to the server code                                                                             |
| Reviews                             | Went through the pull requests, and approved each one only when it fit                                         | Claude Opus 5.6 agents that had not written the code under review                                                                |
| Genie's model                       | Chose Claude Sonnet 5.6 after comparing it with Opus 5.6. Neither broke a rule, and Sonnet cost less than half | Ran the same twelve longer chats on both                                                                                         |

**Where I checked it.** I went through Genie myself many times, testing it the way a customer would. That is how I found the "add one of each" problem. I proposed that asking a second time should count as a yes and that the ticket should show the amount over the limit. That became decision 8.

**Where AI is not used.** The model has no say in allergies, diets, spending limits, reading a yes or placing an order. No model judges the evals.

## Run it locally

You need Node 22 or newer and Docker.

```sh
npm ci
cp .env.example .env.local     # then set BETTER_AUTH_SECRET: openssl rand -base64 32
npm run db:up                  # Postgres in Docker, on port 5433
npm run db:setup               # tables, 120 restaurants, 3,000 dishes
npm run db:demo                # the test logins
npm run dev                    # http://localhost:3000
```

Put a [Claude Console](https://platform.claude.com) key in `GENIE_API_KEY` to talk to Genie. Without one, Genie says it is offline and the rest works. For another provider, set `GENIE_BASE_URL` to its OpenAI-compatible endpoint and change `GENIE_MODEL`.

```sh
npm test                       # 1,357 unit and integration tests, on a separate database
npm run test:conformance       # 329 black-box checks of the running app
npm run lint && npm run typecheck
```

CI runs all of these on every pull request. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers Vercel and Neon.

<details>
<summary><b>If something does not start</b></summary>

- For a production build, run `npm run build` and then `npm start`.
- To use another port, set `PORT` and change `APP_URL` to match. Genie calls its own tools at that address, and accounts work only on it.
- `npm run db:down` stops the database and keeps the data.
- The test database is made when the Docker volume is first created. If your volume is older, create it once: `docker compose exec postgres createdb -U twiggy twiggy_test`.

</details>

**Stack:** Next.js 16, React 19, TypeScript, Postgres with Drizzle, the official MCP SDK, Vercel AI SDK, Better Auth and Tailwind CSS.

## Known limits

- Another assistant can preview and order without asking its user. The server can prove that a preview happened, not that a person read it.
- Allergy checks are as good as the restaurant's labels, so the app says "no listed peanut" and never "peanut-free".
- One order comes from one restaurant.
- Voice depends on the browser.

## Credits

Restaurants and dishes come from the dataset supplied with the brief, in `data/`. Weather comes from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), which only gets the coordinates of the city centre. Dish photos come from Wikimedia Commons, and the app [credits each one](https://ask-twiggy-genie.vercel.app/credits). They show the kind of dish, not a particular kitchen's plate.

## License

The code is under the [MIT License](LICENSE). The dataset in `data/` and the dish photos are not mine to license: the photos keep the licences shown on the credits page.
