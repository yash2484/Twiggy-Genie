# Twiggy Genie progress

Deadline: **27 Dec 2026, 11:59 PM IST**. Target a tested release on 26 Dec. The live link must stay up until 31 Jan 2027.

## Gates

| Phase                          | Gate             | What is missing                                                       |
| ------------------------------ | ---------------- | --------------------------------------------------------------------- |
| 0. Baseline and seed           | **INCONCLUSIVE** | CI has not run (nothing pushed), no independent check yet              |
| 1. Commerce rules, eval token  | **INCONCLUSIVE** | No independent check yet                                              |
| 2. Checkout and MCP            | **INCONCLUSIVE** | No independent check, and the live HTTPS run needs a deployment        |
| 3. Genie                       | **INCONCLUSIVE** | Never run with a real model                                           |
| 4. Evals, deployment, walkthrough | Not started   | Model provider, Neon, Vercel                                          |

The author's own checks are below. By the project's rules they are not a PASS.

## 22 Dec 2026: the product runs end to end

Branch `feat/phase-1-commerce-mcp`, local only.

**Built:** commerce service, checkout, eight MCP tools, REST API, accounts and guests, the website, Genie with streaming and a tool trace, taste notes, live tracking, eval runner, demo logins, README and ARCHITECTURE.md.

**Checked by the author:**

| Check                                                    | Revision  | Result                              |
| -------------------------------------------------------- | --------- | ----------------------------------- |
| `npm test`                                               | `2a937a0` | 260 of 260                          |
| `npm run build`                                          | `1f464da` | Passed                        |
| `npm run test:conformance` against the production build  | same      | 328 of 328                          |
| Order advancing in the browser over one SSE connection   | `2a937a0` | Three steps seen without a reload   |
| Every page at 390 px and 1366 px                         | `2a937a0` | One overflow found on Explore, fixed |
| Chat to placed order, with a scripted stand-in model     | `6ab8d19` | Works. Says nothing about a real model |

**Found and fixed**

- Search took a restaurant's name for food: "chicken biryani" in Delhi returned kathi rolls from Biryani Express 93. The blind conformance suite caught it. Fixed in `b47e9b2`.
- A delivery point far from its city overflowed the travel time column at checkout. Refused when the profile is saved now.
- "Show on ticket" did nothing while a cart was open, and never opened the sheet on a phone. Fixed in `2d112d9`.

**Open decisions**

- Model provider for Genie.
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
