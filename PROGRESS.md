# Twiggy Genie progress

Deadline: **27 Dec 2026, 11:59 PM IST**. Target a tested release on 26 Dec. The live link must stay up until 31 Jan 2027.

## Gates

<<<<<<< HEAD

| Phase                             | Gate             | What is missing                                                                                              |
| --------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------ |
| 0. Baseline and seed              | **INCONCLUSIVE** | CI has not run (nothing pushed), no independent check yet                                                    |
| 1. Commerce rules, eval token     | **INCONCLUSIVE** | No independent check yet                                                                                     |
| 2. Checkout and MCP               | **INCONCLUSIVE** | No independent check, and the live HTTPS run needs a deployment                                              |
| 3. Genie                          | **INCONCLUSIVE** | Never run with a real model                                                                                  |
| 4. Evals, deployment, walkthrough | Not started      | Model provider, Neon, Vercel                                                                                 |
| =======                           |
| Phase                             | Gate             | What is missing                                                                                              |
| --------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------ |
| 0. Baseline and seed              | **FAIL**         | Lint failed on a clean checkout. Fixed, waiting for the re-check and CI                                      |
| 1. Commerce rules, eval token     | **FAIL**         | Three bugs, below. Fixed, waiting for the re-check                                                           |
| 2. Checkout and MCP               | **FAIL**         | A guest's quote could cross accounts. Fixed, waiting for the re-check. The live HTTPS run needs a deployment |
| 3. Genie                          | **INCONCLUSIVE** | Never run with a real model                                                                                  |
| 4. Evals, deployment, walkthrough | Not started      | Model provider, Neon, Vercel                                                                                 |
> > > > > > > feat/phase-1-commerce-mcp

The author's own checks are below. By the project's rules they are not a PASS.

## 22 Dec 2026: independent check of `6acfd95`

A separate Opus 5.6, which had written none of the code, chose its own probes against a running build. Verdict: **not ready**.

PASS: 0.1, 0.3, 1.3, 1.4, 2.1, 2.2, 2.4 to 2.8, 3.2. FAIL: 0.2, 1.1, 1.2, 1.5, 2.3, 3.1.

| Found                                                                                                                                                            | Severity | Now                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| Signing in moved a guest's unused quote to the account. With equal version numbers it ordered a chicken and a peanut dish for a vegetarian with a peanut allergy | High     | Unused quotes stay with the guest, and an order needs the quote and the cart to hold the same dishes |
| Two chats adding an allergy at once lost one, 40 times out of 40                                                                                                 | High     | Added under a row lock                                                                               |
| `npm run lint` failed on three documents                                                                                                                         | Medium   | Formatted                                                                                            |
| Refused messages counted toward everyone's daily limit, so one person could switch Genie off                                                                     | Medium   | Only messages a model answered count                                                                 |
| Auth errors could print a session token to the log                                                                                                               | Low      | The log keeps the first line of the message only                                                     |
| A budget of ₹0.001 or a NUL byte gave a 500                                                                                                                      | Low      | Refused with 400                                                                                     |
| "yes 👎" and "ok ❌" counted as a yes                                                                                                                            | Low      | Not a yes                                                                                            |
| "Empty the ticket" and "go over budget" still applied after the ticket changed                                                                                   | Low      | Genie asks again                                                                                     |
| 100 MB bodies and 1 MB ids were accepted                                                                                                                         | Low      | 64 KB and 64 characters                                                                              |
| "Please don't cancel my order" gave the model the cancel tool                                                                                                    | Low      | It does not                                                                                          |
| "Peanut butter" and "dairy products" were only a warning                                                                                                         | Low      | Enforced                                                                                             |
| Notes past the twentieth were kept but not shown                                                                                                                 | Low      | The oldest is forgotten                                                                              |
| Two yeses sent at once on a large order leave a question that no longer works                                                                                    | Low      | **Accepted.** Nothing is ordered, and asking again works                                             |

While fixing the second one: the profile page could be opened before an allergy was added in chat, and saving it then wiped the allergy. The save is refused now, and the page refreshes.

## 22 Dec 2026: the product runs end to end

Branch `feat/phase-1-commerce-mcp`, local only.

**Built:** commerce service, checkout, eight MCP tools, REST API, accounts and guests, the website, Genie with streaming and a tool trace, taste notes, live tracking, eval runner, demo logins, README and ARCHITECTURE.md.

**Checked by the author:**

| Check                                                   | Revision  | Result                                 |
| ------------------------------------------------------- | --------- | -------------------------------------- |
| `npm test`                                              | `2a937a0` | 260 of 260                             |
| `npm run build`                                         | `1f464da` | Passed                                 |
| `npm run test:conformance` against the production build | same      | 328 of 328                             |
| Order advancing in the browser over one SSE connection  | `2a937a0` | Three steps seen without a reload      |
| Every page at 390 px and 1366 px                        | `2a937a0` | One overflow found on Explore, fixed   |
| Chat to placed order, with a scripted stand-in model    | `6ab8d19` | Works. Says nothing about a real model |

**Found and fixed**

- Search took a restaurant's name for food: "chicken biryani" in Delhi returned kathi rolls from Biryani Express 93. The blind conformance suite caught it. Fixed in `b47e9b2`.
- A delivery point far from its city overflowed the travel time column at checkout. Refused when the profile is saved now.
- "Show on ticket" did nothing while a cart was open, and never opened the sheet on a phone. Fixed in `2d112d9`.

**Open decisions**

- Is a profile `budget` a hard cap? We refuse the edit and let the user lift it (ADR 3). The organisers have not confirmed that.
- Do the hidden tests add D0001 for a user outside Bengaluru? We refuse with `OUT_OF_DELIVERY_AREA`.

**Next:** independent verification, dish photos, push and CI, a real model and the evals, deployment, then bonuses.

## Dec 22, 2026: kickoff readiness

- Yash approved Option A and the priority order. The signed-in Build dashboard, as confirmed by Yash, gives the deadline as **Dec 27, 11:59 PM IST**. Target a tested release on Dec 26. Keep the link up through Jan 31, 2027. The walkthrough is required after submission.
- Local branch `build/phase-0-foundation`, baseline `501a285`: planning notes and supplied dataset only. No remote heads at preflight. No application, CI, deployment or runtime results yet.
- Dataset preflight: all six local files matched the source archive. Verified 120 restaurants, 3,000 dishes, 40 intents, stable IDs and zero orphan dishes. See [dataset evaluation](docs/DATASET_EVALUATION.md).
- Node, npm and Docker CLI available. Docker Desktop Linux engine now responds with server version 29.5.3. Use a dedicated local development database. No shared database access needed for kickoff.
- Claude in Chrome was unavailable to the Claude delegate. Dashboard deadline evidence comes from Yash's copy.
- **Phase 0 gate: INCONCLUSIVE.** No runnable importer, clean install, second seed, CI result or independent verification yet. Next: on kickoff, establish the application baseline and repeatable local seed, then prove the authenticated MCP checkout with two isolated users before UI polish.
- GitHub repository had no remote branches at preflight. Yash explicitly authorized pushing this current state; publish the initial repository branch after committing the corrected deadline/status notes.
- Opus 5.6 is not visible in the current T3 provider catalog check. Use it when the route appears; report the limitation and never silently substitute another Opus version.
