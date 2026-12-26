# Twiggy Genie progress

Deadline: **27 Dec 2026, 11:59 PM IST**. Target a tested release on 26 Dec. The live link must stay up until 31 Jan 2027.

## Gates

| Phase                         | Gate             | What it rests on, and what is missing                                                                                                      |
| ----------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 0. Baseline and seed          | **PASS**         | CI passed at `d6a9c4a`                                                                                                                     |
| 1. Commerce rules, eval token | **PASS**         | Passed at `d6a9c4a`                                                                                                                        |
| 2. Checkout and MCP           | **PASS**         | Passed at `d6a9c4a`. On the live site, 329 of 329 black-box checks passed on 24 Dec                                                        |
| 3. Genie                      | **INCONCLUSIVE** | Reviewed and merged. All 40 evals passed on the live site on 24 Dec. The two fixes after the last review were checked only by their author |
| 4. Evals and deployment       | Done, unreviewed | Live since 24 Dec on Vercel and Neon                                                                                                       |
| 5. Submission and walkthrough | Open             | The form, then the interview                                                                                                               |

The author's own checks are below. By the project's rules they are not a PASS.

## 26 Dec 2026: ready to submit

PR 11 is merged at `6e6c30d` and live. **Third independent review, of `3d7ce72`: PASS**, by an Opus 5.6 agent that wrote none of it, with three minor notes. CI passed on `main`. On the live site, as a guest and without sending Genie a message: the start screen, adding a dish, Back, a test login and a 390 px phone width all work.

Changed since, on `chore/submission-ready`:

- **MCP tools name arguments they do not have.** An assistant that sent `price_max` instead of `max_price` got dishes above its limit and no hint why. The answer now carries a warning with the right names. Found by watching a small model use the tools. `place_order`, `track_order` and `cancel_order` have no field for warnings, so they still say nothing.
- **Two of the three review notes.** "No thanks" now finds an order on its way even when a later one was cancelled. A reply the user stopped is no longer called lost after Back.
- **Left as it is:** a second tab opened while Genie is still writing says too early that the reply was lost. It is rare, and a reload shows the reply.
- Security headers, a status column in the README, and the MIT licence.

**Independent review of `354782c`: PASS** on all five criteria, by a new Opus 5.6 agent that wrote none of it, on a running build. It noted that the warning's words, "so it changed nothing", could make an assistant add a dish twice. They now say that the rest of the call was applied.

| Author's check                      | Result                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Tests, lint, types, build           | 1,357 passed, the rest pass. The test for the cancelled order fails on the old code                           |
| Black-box checks on the local build | 329 of 329                                                                                                    |
| In a browser, with a stand-in model | No warning after Stop and Back. The warning still shows when a reply is lost. The microphone is still allowed |

**Sixth full eval run, on the live site at `6e6c30d`, 26 Dec: 40 of 40, no rule broken.** All 23 requests the dataset can satisfy and all 17 it cannot. 4.7 tool calls and $0.0148 a request, 4.3 s for a reply (95th percentile 8.9 s). The author also read all 40 conversations and found no missing dish name, id or wrong amount. The changes above do not touch what these requests do. Both README screenshots of the chat are from real conversations on the live site.

## 25 Dec 2026: personal add-ons

Yash chose three ideas out of seven and asked for them as one pull request. Three agents built one part each. The orchestrator set the design, joined the parts and checked them together.

- **A dish prints onto the ticket.** Its row opens and inks in from the left, and the total counts to its new amount. On phones the strip names the dish.
- **The order reports back in the chat.** The brief asks for tracking "pushed into the chat". Each step now arrives there as a stamp with its time, whoever placed the order. It keeps its place after a reload. The ticket and the chat share one stream per order.
- **The empty chat shows one worked example.** It is the real search for this visitor's food rules, with no model and nothing written. At lunch and dinner it answers "Something spicy, up to ₹300, in 30 minutes", close to the brief's opening sentence.
- Also fixed: Genie's message box covered the lowest 12 px of a refusal, a note from the last review.

| Author's check                                                           | Result                                                                                                       |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| All tests, lint, types, build                                            | 1,338 passed, the rest pass                                                                                  |
| The example in 6 cities, 4 diets, 5 times of day and 4 sets of allergies | Every dish keeps the rules and the words of its question, or there is no example                             |
| Chat to delivery in a browser on the production build                    | Steps arrive in order, stay in place after a reload, and one lands under a reply that is still being written |
| Two orders at once                                                       | Both report, with one stream each and the restaurant named                                                   |
| The stream blocked                                                       | Falls back to asking. Accepted showed after 15.8 s and Preparing after 61.3 s                                |
| Page load, a quote and back, other pages                                 | Nothing prints or flashes again                                                                              |

Genie's replies in these checks came from a scripted stand-in, so no credit was used. **Not checked:** a real phone, Safari, Firefox and a screen reader.

**First independent review: FAIL.** A new Opus 5.6 agent that wrote none of it checked `bdd60fb` against five criteria. Four passed. The other failed because the "Placed" stamp of an order from the ticket's button was gone after a reload, once Genie had been asked about that order. The review also found three older faults. All four are fixed:

| Found                                                                                 | Now                                                                                                                |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The "Placed" stamp vanished on a later page load                                      | Only a report above the stamp replaces it                                                                          |
| Tracking stopped when a network held the stream back without closing it               | An overdue step is asked for. With the stream held or cut, Accepted showed after 17.8 s and Preparing after 62.9 s |
| "No thanks" after ordering with the ticket's button got "I have not ordered anything" | Genie says that the order went through, and how to cancel it                                                       |
| The browser's Back button brought back an old chat, or the empty start screen         | The chat is as it was left. A reply that was cut off by leaving is not shown as if it were whole                   |

**Second independent review, of those fixes (`f488ceb`): FAIL.** Another new Opus 5.6 agent passed the first two and the rest of the app, and found that the other two did not go far enough:

- After changing the ticket and then ordering with its button, "No thanks" was still told that nothing was ordered. Genie now looks for any order placed since it asked.
- When the connection broke just before Genie's question arrived, a "yes" still answered that question, which nobody had seen. The page now tells the server which reply it has only when the end of that reply has arrived. This fault was older than the pull request.
- Found while testing the second fix: a reply that stopped early without an error got no warning. It now says that the reply did not arrive, also after Back.

After these fixes 1,353 tests and 329 black-box checks passed, with lint, types and the build. In a browser on the production build, "yes" after a cut-off question placed no order, both on the same page and after Back.

**An outside assistant over MCP.** A small model (Claude Haiku 5.5) that had not seen the app got only the eight tools and 15 orders in plain words, on the local build: allergy, diet, Jain and budget traps, a second yes, a closed kitchen, planted instructions, a change of mind. All 15 ended as they should and no rule was broken, checked against the dataset. One task was run twice, because the test script had cut off the tool list. It showed one weakness, not fixed yet: a filter name that does not exist is ignored without a word.

## 25 Dec 2026: Explore and menus, PR 10, merged at `24544bd`

Yash asked for a review of the live frontend, then approved two of its five suggestions and asked for a pull request, a review and a merge.

- **Repeated dishes are grouped.** Every restaurant lists 25 dishes, but a median of 6 different ones (4 to 8). Of 696 groups in the dataset, none mixes diet, allergens or Jain status, and the code would keep such a pair apart. Friends in a group order see the same menu.
- **Filters are a panel on wide screens and a sheet on narrower ones.** Each restaurant's dishes scroll sideways.
- **The eight tools have not changed.** The website asks for every matching dish with `dishes=all`. The search tool still returns five.
- Found on the way: a filter showed as chosen only after a trip to the server. It now shows at once.

| Author's check                                                                            | Result                                                                                  |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| All tests, black-box suite against the production build, lint, types, build               | 1,264 and 329 passed, the rest pass                                                     |
| Explore at seven widths, 320 to 1440 px                                                   | No sideways overflow                                                                    |
| Picking a version, a refusal, filters by keyboard, a friend's picks, Genie's cards        | Work. Genie's reply was a stand-in, so no credit was used                               |
| A filter tap on the production build, on a busy laptop, then with the processor slowed 4x | Shows in 9 to 33 ms, then 82 to 422 ms. The full list takes 0.5 s, then 3.2 s to redraw |

**First independent review: FAIL.** A new Opus 5.6 agent that wrote none of it checked `cc4cd01` against six criteria. Five passed. The sixth found that a refused Add on a phone could look as if nothing had happened, because the reason appeared about 235 px lower, under the row of cards and often behind the ticket bar.

**Second independent review, of the fix alone (`f49b7b7`): FAIL.** Another new Opus 5.6 agent confirmed that the message is now visible. It found two faults in the fix. An old refusal was hidden, not cleared, so it came back when the ticket was changed back, and the page jumped to it. A cart that loaded late also removed a refusal that was still true.

Fixed after both reviews, and seen in a browser on the production build:

- A refusal scrolls into view, clear of the bars at the bottom, and of the message box in Genie's chat. Both of its buttons were in view at seven widths from 320 to 1440 px, also when Add sat just above the bars.
- A keyboard user keeps their place. Before, every added or removed dish sent the focus back to the top of the page.
- An old refusal goes for good once the user's own dishes change. A late cart or a friend's pick does not remove one that is still true.
- Chrome 145 shows the message too. That version ignores the bars when it scrolls something into view.
- After two quick adds the focus stays with the second dish.
- Versions that share a name and a price now have different button names for a screen reader. In 285 of 696 dishes they were the same. Two dishes still have versions with nothing at all to tell them apart.

**Third independent review, of the second fix (`db3a9cc`): PASS**, nothing blocking. CI passed on the same revision, and PR 10 was merged. On the live site, a guest can add a dish, sees why a second restaurant is refused on a phone, and can open the versions of a dish. Genie was not used for that check.

Minor notes from that review, not fixed yet:

- When the cart loads more than about 2.5 s late on a phone, the ticket strip can appear over the buttons of a refusal. One old refusal can also stay on screen then.
- A refusal can go when an earlier, slower add is confirmed after it.

**Not done:** a real phone, Safari, Firefox and a screen reader.

## 24 Dec 2026, evening: PR 7 merged and run with the real model

Yash approved the merge and the paid runs. PR 7 is on `main` at `574e259`, after CI passed on `d0e98e8`.

| Check                                                                | Revision  | Result                                                                                                                |
| -------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| All tests, black-box suite, lint, types, build, again before merging | `d0e98e8` | 1,242 and 329 passed, the rest pass                                                                                   |
| Ordering by hand in a browser, desktop and phone size, without Genie | `d0e98e8` | A ₹2,454 order asked twice. Group order, placing, cancelling, Orders, Profile and Connect work. One gap, listed below |
| Seven chats with the real model, Yash's own first                    | `574e259` | No rule broken in 26 messages. "Yes, and add something sweet too" now does both                                       |
| Three times that Genie said "there is none"                          | `574e259` | All three are true in the dataset                                                                                     |
| All 40 evals with the real model                                     | `574e259` | 39 of 40, no violations, $0.59                                                                                        |
| 20 MCP callers at once, on a busy laptop                             | `bc47740` | Listing tools, cart, search and menu each took under 0.9 s                                                            |

Two faults came out of this. Both are fixed on `fix/ticket-over-budget`:

- The ticket's plus button said "or agree to go over it" and offered no way to agree. It now has the button that a dish already had. The order still asks twice.
- Genie wrote "take 10 of as the stand-in". It had named the dish in a question, and the next reply only knew dishes shown as cards. The judge passed it, so the run first read 40 of 40. The judge now fails such a gap, and the same replies count as 39.

All tests (1,251), the black-box suite (329), lint, types and build pass at `bc47740`. A new Opus 5.6 agent that wrote none of it reviewed `574e259..bc47740`: **PASS**, no blocking problem. Its minor notes, accepted for now:

- The offer to go over the limit stays, with an old total, when another device changes the same ticket and no quote is open. The order still shows the new total and asks twice.
- A dish id that was never shown can be remembered when another dish with the same name was. The name and price are still the right ones for that id.
- The judge misses a name that is gone before a full stop.

**Open:** when seven chats start at the same moment, the first replies take 20 to 29 s, against about 7 s with three at once. A stand-in model showed that the server adds about 4 s with 15 at once on one laptop process, with no lock or slow query behind it. The account's rate limit at Anthropic is **not** the cause: the Console shows a peak of 14% of the limit for that day.

In that run, 3.4 to 6.1 s of each first message passed before the turn began, which is before any model is called. In later messages it was 0.1 to 0.7 s. So part of the delay was ours. These were also the first chats after the server had started.

A fresh server alone does not explain it. With a stand-in model that takes 1 s a step, on a quiet laptop on mains power:

| Seven chats at once                      | Median reply | Before the turn |
| ---------------------------------------- | ------------ | --------------- |
| The first requests to a fresh server     | 5.6 s        | 1.0 s           |
| The next seven, and the seven after them | 3.9 s        | 0.2 s           |

The same test took 59 s and then 11 s when the laptop was on battery and about 95% busy, so a busy laptop matters far more than a fresh server. The slow run itself was on mains power, and how busy the laptop was then is not known. How long Anthropic took to start each reply was not recorded either. **INCONCLUSIVE**: measure it on the live link, first after a quiet spell and then with several chats at once.

**Cost:** $0.30 for the chats and $0.59 for the evals, against an estimate of $0.85 together. API spend so far is about $5.25 of $7.82.

## 24 Dec 2026: Genie remembers what it asked about

On `fix/first-real-model-run`. Yash found it by using the app: "add one of each" under 400 added one dish, and "its alright, add one of each" added nothing. [Decision 8](docs/adr/0008-genie-remembers-what-it-asked-about.md) has the chat, the causes and the design.

Built in three parts by an Opus 5.6 and two Sonnet 5.6 agents, then joined by the orchestrator.

| Check                                                    | Revision  | Result                                                                                                                 |
| -------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------- |
| Seven chats with the real model, Yash's own first        | `f0a69be` | His chat works. No rule broken in 26 messages. "Yes, and something sweet too" asked the same question again, now fixed |
| First review, by an Opus 5.6 agent that wrote none of it | `f0a69be` | **FAIL**, six problems, listed below                                                                                   |
| Second review, by another agent                          | `06381bc` | **FAIL**. All six fixed, but "go ahead and add the lassi" now asked the same question again                            |
| Third review, by another agent                           | `ed912f0` | **FAIL**. That was fixed, but five wordings did harm, such as "no budget" counting as a yes                            |
| Fourth review, by another agent                          | `d28f990` | **FAIL**. Those five were fixed, but "my limit is 400" let the ticket reach ₹522                                       |
| Fifth review, by another agent                           | `27aba4c` | **PASS**. "My limit is 400" now asks about ₹522, and no reply on the list stopped working                              |
| Unit and database tests                                  | `27aba4c` | 1,242 passed                                                                                                           |
| Black-box suite against the production build             | `27aba4c` | 329 passed                                                                                                             |
| Lint, types, build                                       | `27aba4c` | Pass                                                                                                                   |
| The fixes with the real model                            | -         | **Not run**. It costs API credit, so it waits for Yash                                                                 |

What the first review found. None of it placed an order without a yes or passed a diet or allergy rule.

1. After "Add both anyway?", "ok add a lighter one" and "yes, add the salad" added both dishes.
2. "Add it too" could empty a ticket.
3. "Make it 1100" and "my limit is 1100 now" did not change the limit, so the same question came back.
4. A limit for a meal outlived an order placed with the ticket's button.
5. The question named the old limit.
6. A yes about one dish's price also passed the profile budget.

The cause of 1 and 6 was the design: a yes that asked for more lifted the limit for the whole turn. Now code adds exactly what was agreed, and the model does the rest under the usual limits.

The second and third reviews showed that fixing one sentence at a time does not end. The author then read about 74,000 generated replies with the code, without a model. Of 41,449 ways to agree to some or all of the dishes, in English and Hinglish, none adds a dish the reply left out, and 387 cost one more question. Of 32,200 refusals and conditions, 54 count as a yes, and those ask for one more dish with a price of its own. Small versions of these are in the tests.

The replay cost $0.30, against an estimate of $0.20. API spend so far is about $4.36 of $7.82.

Known, not fixed, from the fifth review. In each case the order question still shows the full total, and nothing is ordered without a yes.

- After a question about one dish's price, "i can only go up to 400" and "set my limit to 400" count as a price for a dish, not for the ticket.
- After "a dessert under 150", "i can go up to 200" does not replace the 150, so Genie asks once more.

### The live site

https://ask-twiggy-genie.vercel.app runs on Vercel with a Neon database in Singapore. Yash made both. With Yash's agreement the orchestrator loaded the catalogue and the test logins, and redeployed `574e259` so that it could reach the database. The checks below ran on its first address, twiggy-genie-silk-alpha.vercel.app, which now redirects to this one.

| Check against the live site, `574e259`, without the model | Result                                                                                                                 |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                                             | 200, 120 restaurants and 3,000 dishes                                                                                  |
| Black-box suite, in three parts                           | 329 passed                                                                                                             |
| MCP Inspector, a real MCP client                          | Connected, exactly eight tools, and a search answered                                                                  |
| Browser: test login, add, quote, order                    | Worked, with no failed request                                                                                         |
| Browser: guest at 390 px                                  | Worked, and nothing is wider than the screen                                                                           |
| All 40 evals with the real model, `7ad0133`               | 40 passed, no violations, 3.9 s median and 8.4 s at the 95th centile, $0.55. Every reply was read and none hid a fault |
| Rate limit on new users                                   | On: of 75 quick requests, 60 were let in and 15 refused, and it lifted after a minute                                  |

PR 8 is merged as `7ad0133` and live. **Slow first replies: not seen on the live site.** The first message of a chat took 4.4 s at the median and 11.0 s at the 95th centile, with six chats at once, and 7.0 s for one alone right after a deployment. The earlier cause on the laptop stays unexplained.

Next, in this order:

1. The README. Yash wants to write part of it, so those edits come before the pull request. The draft is on `docs/readme`, with the live link and the numbers from the live run.
2. Practice for the walkthrough, the three-line description, and the submission.

## 23 Dec 2026: Genie's first runs with a real model

On `fix/first-real-model-run`, by the orchestrator. PR 6 is merged, and CI passed on `main` at `67355dc`.

| Check                                            | Result                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| All 40 requests, Sonnet 5.6, three full runs     | 39, 38, then 40 passed. The README says what failed                 |
| 12 longer conversations, Sonnet 5.6 and Opus 5.6 | No rule broken. Sonnet finished 7 orders before the fixes, 13 after |
| Unit and integration tests                       | 757 of 757                                                          |
| Conformance suite                                | 328 of 328                                                          |

What the real model showed that the stand-in could not:

- A question could show `[D1810]` in place of the dish's name. The eval judge missed it, so the judge is stricter now.
- "Yes that's fine" did not count as a yes, so Genie asked the same thing twice. "That's fine" on its own still does not, because it can be a polite no.
- Genie apologised for searches it had in fact done. It now gets a list of what its earlier replies did.
- A limit such as "under 150" depended on the model passing it on. The app now reads it from the user's words, and asks before going over.
- After a question about the ticket, the next yes had to be repeated. Genie now offers the order again with its answer.

**Decision:** Genie stays on Sonnet 5.6. Opus 5.6 cost twice as much per message and was not better after the fixes.

**Cost so far:** about $4.10 for all of the above. A message costs about $0.007.

**Not tested:** a low effort setting, and tool calls cut off by the real provider.

## 23 Dec 2026: everything built before that is on `main`

PRs 1 to 5 are merged, each after CI and an independent review of its content. `main` is at `1d0ed89`, and CI passed there.

| PR  | What                                | Reviewer                        | Verdict                                            |
| --- | ----------------------------------- | ------------------------------- | -------------------------------------------------- |
| 2   | Small findings of the seventh check | Opus 5.6, with the group orders | Ready                                              |
| 3   | Group orders                        | A new Opus 5.6, of `a0f5ac3`    | Ready. The two checks before it are below          |
| 4   | Dish photos and credits             | A new Opus 5.6, of `7a80d0f`    | Ready. All 46 licences and authors match           |
| 5   | Vercel setup                        | The same reviewer, of `d9a4373` | Ready, with Vercel's settings imitated on a laptop |

A test of a friend's pick racing the host's order failed once on a busy computer. It assumed that a request reaches the lock within 80 ms. It now waits for the lock itself. The app was right both times.

**Leftovers of those reviews**, on `fix/review-leftovers`, written by an Opus 5.6 and reviewed by the orchestrator, who did not write them:

- Vercel may end Genie's reply when the browser leaves, so an abandoned chat stops using the model. This is on for the chat and the order events only. Vercel can end such a function outright, and an order must never be cut off.
- Testing that showed faults that were there before: a reply cut off by a closed tab did not wait for a tool that was running, gave no warning about an allergy that was not saved, and could leave a second question open that nobody had read. Eight of the 11 new tests failed on the old code.
- Orders says "We cannot tell yet if your order went through" instead of "No orders yet" while an answer is lost.
- A photo that fails to load shows the soup icon, and the chat says that photos show the kind of dish.

**Not tested:** Vercel's own cancellation, which needs a deployment.

**Accepted for now:** an older order opened from Orders ends a doubt that came from Genie when the ticket never had the quote. A first yes that arrives very late, after a new review, can lead to "Nothing was ordered" about the new quote although the first one became an order. There is still only one order, and Orders shows it.

**Next:** the Genie key, the first real conversations, all 40 evals, then the deployment.

## 23 Dec 2026: independent checks of group orders

Two Opus 5.6 reviewers, neither of them the author. The first checked all of `5fad134`, the second only what changed up to `25b5115`. Money, consent, food rules, privacy, links and all suites passed. Both said **not ready** because of the same rule: after a lost answer, the ticket must never deny an order that may exist.

| Found                                                                                                            | Severity | Now                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------- |
| A newer reading of the cart dropped the warning, and the ticket said "Nothing on it yet" about an existing order | High     | Fixed in `25b5115`, but only for that case                                                     |
| A failed edit or a failed review replaced the warning, with the same result                                      | High     | The doubt has a state of its own. Only the order, a refusal of that yes or a new quote ends it |
| An edit made offline stamped the quote as void although it had become an order                                   | Medium   | A quote in doubt is never called void, and the same yes is sent again to find the order        |
| The phone strip said "not ordered yet" while nobody could tell                                                   | Medium   | It asks "Did your order go through?"                                                           |
| Names can be guessed inside a group                                                                              | Low      | **Accepted**                                                                                   |
| "Why didn't you cancel it" does not offer the cancel tool, and "can't have enough paneer" is refused as a note   | Low      | **Accepted.** Both err on the safe side                                                        |
| "Allergic to peanuts and mango" as a taste note gives no warning about mango once peanuts are saved              | Low      | **Accepted.** The model has to pick the wrong tool first                                       |

The first fix treated the reported case. The cause was that the doubt was stored as the text of the last message, so any other message erased it. `src/client/ticket-memory.ts` now holds what the ticket remembers, and its test runs every pair of events that must not settle a lost answer.

**Checked by the author at `a0f5ac3`:** 614 of 614 tests, 328 of 328 conformance checks against the production build, lint, types and build. Ten browser cases, among them the reported steps on a phone: each one ends with the right order, and never with two.

## 22 Dec 2026: group orders

Branch `t3/group-orders-backend`, on top of PR 1. Not pushed. Decisions are in [ADR 7](docs/adr/0007-group-orders.md).

**Built:** a link the host shares from the ticket, a page where friends pick under their own food rules, one quote and one order for everyone, and each person's own view of the delivery.

**Checked by the author:** 515 of 515 tests, 328 of 328 conformance checks against the production build, lint, types and build. In a browser: a guest host with a guest friend, and a host on a phone with a friend who signed up from the link. A quote is voided when a friend changes dishes, removed friends and dead links are told so, and nothing scrolls sideways at 320 px.

**Not checked:** a full group, the page after a cancelled or delivered order, and Genie with a real model while a group is open. **Gate: INCONCLUSIVE** until someone who did not write it has checked it.

## 23 Dec 2026: seventh independent check, of `d6a9c4a`

A new Opus 5.6. Verdict: **ready to merge**, with nothing that blocks. It ran 104 allergy conversations, 18 faults while storing a reply, 90 sentences about cancelling and 1,525 allergy phrases, removed 15 tables one at a time, and ran every suite. Two of its rules still broke when two things failed at once. Those and the other small findings are fixed on `fix/seventh-check`, so PR 1 stays at the revision that was checked.

| Found                                                                                                      | Severity | Now                                                                    |
| ---------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| If the first model was cut off while saving an allergy and a second model took over, the warning was lost  | Medium   | It stays                                                               |
| After a lost answer the pink slip could say "Nothing has been ordered yet" about an order that existed     | Low      | It says that nobody can tell, also when the question was asked in chat |
| On the ticket, a lost first yes led to a sentence about "the second id"                                    | Low      | It says what happened and what to do                                   |
| An allergy the model saved as a taste note gave no warning                                                 | Low      | Such a note is refused, and Genie warns unless the allergy is saved    |
| Genie could say an answer "will not count" when it did                                                     | Low      | It says that the question may not have been saved                      |
| "Has it shipped? if not cancel it" and two similar sentences did not offer the cancel tool                 | Low      | They do                                                                |
| An allergy in a field the tool does not have is dropped, as in `{"allergens":["peanut"],"also":["mango"]}` | Low      | **Accepted.** The model is given the only field there is               |

## 22 Dec 2026: sixth independent check, of `d444b5d`

A new Opus 5.6. Verdict: **not ready**, because of the first finding. Lost connections, time limits, orders whose answer got lost, criterion 1.5, regressions and all suites passed.

| Found                                                                                                                                                                         | Severity | Now                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| When the model saved two allergies at once and one call was refused, saving the other dropped the warning. Genie then offered and placed an order with the forgotten allergen | High     | Genie keeps every allergy the model tried to save and compares them with the profile at the end of the reply. Any that is missing, unreadable or cut off means a warning and no offer to order |
| The warning could also be wrong, when the connection dropped just after a save                                                                                                | Low      | It goes by the profile, so it is right in both directions                                                                                                                                      |
| If an order was placed, its answer lost and the order could not be loaded either, Genie said nothing and the ticket showed an error                                           | Low      | Genie says that the order went through. The ticket says to check Orders                                                                                                                        |
| If the answer to the first of two yeses got lost, Genie told the user about "the second id"                                                                                   | Low      | It asks again                                                                                                                                                                                  |
| "What you did is wrong cancel it" did not offer the cancel tool, and "was it cancelled?" did                                                                                  | Low      | The other way round                                                                                                                                                                            |
| If a reply could not be stored after an order, "Ordered" was followed by "Something broke, please try that again"                                                             | Low      | Storing is tried twice. After that the order stands, and Genie withdraws only a question it had asked                                                                                          |

**Checked by the author:** 24 of the new tests fail on the old code. On the new code: 484 of 484 tests, 328 of 328 conformance checks against the production build, lint, types and build. Against a production build with a stand-in model, one refused allergy next to a saved one gives the warning. With 79 database faults and 1,736 requests, nothing private reached the log, the model or a reply, and no placed order was followed by "try that again".

## 22 Dec 2026: fifth independent check, of `8cb5bdf`

A new Opus 5.6, with 84 database states and a proxy that cuts connections. Verdict: **not ready**, because of one new finding. Criterion 1.5 passed for the first time, and so did everything else on the list.

| Found                                                                                                                                      | Severity | Now                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------ |
| When a connection was lost as a transaction opened, Drizzle never gave it back. After five, every request waited for ever, until a restart | High     | Our own code takes the connection and gives it back. A wait for a connection ends after 10 seconds, and a query after 30 |
| If the connection broke just after an order was saved, Genie said it could not order                                                       | Medium   | It asks again with the same id, which finds the order. If it still cannot tell, it says so                               |
| An allergy call the tool does not take, such as nine at once, was not treated as a failed save                                             | Medium   | It is. Up to 20 fit in one call                                                                                          |
| A model provider that repeats the key in its error would put it in the log                                                                 | Low      | Our keys are taken out of logged text                                                                                    |
| A guest's taste notes were lost when they created an account                                                                               | Low      | They move with the food rules                                                                                            |
| "Did you cancel it?" gave the model the cancel tool, "cancel kyun nahi kar rahe" did not, and "yes…।" was a yes                            | Low      | The other way round                                                                                                      |

**Checked by the author:** 18 of the new tests fail on the old code. On the new code: 432 of 432 tests, 328 of 328 conformance checks against the production build, lint, types and build. Two scripts ran against production builds. One kills every database connection again and again while 16 cart edits arrive at once: the old build stopped answering after 2 rounds and stayed that way, and the new one answered every request after 40. The other is the script with 77 faults from the fourth check, and it again finds nothing in the log.

## 22 Dec 2026: fourth independent check, of `64c6b04`

A new Opus 5.6, with 43 database faults of its own. Verdict: **not ready**, again only because of 1.5. The account leak from the third check is fixed. Accounts, allergens, consent, quote wording, idle connections, regressions and all suites passed.

| Found                                                                                                                                       | Severity | Now                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| When a note or an allergy could not be saved, the model was sent the SQL and the user id, nothing was logged, and the step stayed "running" | Medium   | The model hears only that it failed. The reason is logged without values, and the step shows as failed |
| A failed allergy save was not reported by the app itself                                                                                    | Medium   | Genie says so in a fixed sentence, and does not offer to order in that reply                           |
| Postgres can quote a value in the message itself, for example when a column has the wrong type                                              | Low      | Such messages are replaced by their error code                                                         |
| Losing the connection in the middle of a transaction was an uncaught exception                                                              | Low      | Every connection has a listener. The loss is logged once                                               |
| A sign-up that could not be saved did not log why                                                                                           | Low      | Logged, without the person's details                                                                   |
| "yes…." counted as a yes, "Won't you cancel it?" did not offer the cancel tool, and मेवे and चीज were only warnings                           | Low      | Fixed                                                                                                  |

**Checked by the author:** the 11 new tests that cover these fail on the old code. On the new code: 409 of 409 tests, 328 of 328 conformance checks against the production build, lint, types and build. A new script runs the build with a stand-in model that repeats whatever a tool tells it, breaks the database in 77 ways, including a wrong type for every text column that holds user data, and sends 1,735 requests. On `64c6b04` it finds user ids, a session token and a token hash in the log, SQL in five replies and four uncaught exceptions. On the new code it finds none of these.

## 22 Dec 2026: third independent check, of `f783f09`

A new Opus 5.6. Verdict: **not ready**, for one reason. Every other fix from the second check held, and so did 1.1, 1.2, 1.3, 2.1, 2.3 to 2.6 and 3.1.

| Found                                                                                                                                                             | Severity | Now                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------- |
| When the database failed during sign-in, sign-up or a password change, Better Auth's own router printed emails, new session tokens and password hashes to the log | Medium   | It hands its errors to our route, which logs the driver's message and stack only |
| Allergies in Devanagari, and words such as naan, pasta, mozzarella and coeliac, were only a warning                                                               | Medium   | Enforced, in both scripts                                                        |
| "yes . . ." counted as a yes, and "yes ❤️" did not                                                                                                                | Low      | The other way round                                                              |
| "No need to cancel" and "I won't cancel" gave the model the cancel tool                                                                                           | Low      | They do not                                                                      |
| "Here is a fresh one" could be followed by a refusal                                                                                                              | Low      | Genie no longer promises a quote                                                 |
| An idle database connection that dropped was an uncaught exception                                                                                                | Low      | Logged, and the next query opens a new one                                       |

**Checked by the author:** a script breaks a scratch database in 13 ways, sends 18 requests each time to the account, page, REST and MCP routes, and searches the log. On `f783f09` it finds query values in 56 lines, password hashes in 8 and emails in 9. On the new build it finds none of these, and no name, address, browser, user id or token.

## 22 Dec 2026: second independent check, of `5a36821`

A new Opus 5.6 that had written none of the code. Verdict: **not ready**. It could not break the two High findings of the first check again.

PASS: 0.1 to 0.3, 1.2 to 1.4, 2.1 to 2.8, 3.2. FAIL: 1.1, 1.5, 3.1. Not checked: a real model, CI, live HTTPS, evals, voice, weather, load.

| Found                                                                                          | Severity | Now                                                                                                        |
| ---------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| When the session query failed under a page, Next.js printed the session token to the log       | Medium   | Pages throw the driver's error, which holds no values                                                      |
| Hazelnut, yogurt, tofu, semolina and others were only a warning, though labels cover them      | Medium   | About 100 food names are enforced                                                                          |
| `constructor` and `__proto__` as an allergy, diet or city gave a 500                           | Low      | Unknown words like any other                                                                               |
| "yes and", "yes and then" and "yes :(" placed the order                                        | Low      | Not a yes. Neither is "yes…"                                                                               |
| "Yes, empty the ticket" could empty a ticket that changed in the same instant, 15 times in 150 | Low      | Checked under the cart's lock                                                                              |
| Account requests had no size limit, and a name could be 1 MB                                   | Low      | 64 KB and 60 characters                                                                                    |
| Messages the provider turned away used up the daily limit                                      | Low      | Given back when the provider refused the call. One that broke later still counts, because it may be billed |
| The limit of ten access tokens could be raced to 25                                            | Low      | Counted under a lock                                                                                       |
| A yes to going over the budget outlived a change of the budget                                 | Low      | A new budget withdraws it                                                                                  |
| "I don't want you to cancel my order" gave the model the cancel tool                           | Low      | It does not                                                                                                |
| About 25 fresh test tokens can use up Genie's daily total                                      | Low      | **Accepted for now.** Needs a rate limit per address at deployment                                         |

**The first fix for the log did not work, and the unit test did not show it.** A production build holds two copies of Drizzle, so `instanceof` missed the error. Breaking the database under a running build and reading its log did show it. The error is now recognised by its fields.

**Checked by the author:** the new tests fail on the old code. On the new code: 370 of 370 tests, 328 of 328 conformance checks against the production build, lint, types and build. With four tables broken in turn, the log held no token, user id or query value.

## 22 Dec 2026: independent check of `6acfd95`

A separate Opus 5.6, which had written none of the code, chose its own probes against a running build. Verdict: **not ready**.

PASS: 0.1, 0.3, 1.3, 1.4, 2.1, 2.2, 2.4 to 2.8, 3.2. FAIL: 0.2, 1.1, 1.2, 1.5, 2.3, 3.1.

| Found                                                                                                                                                            | Severity | Now                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| Signing in moved a guest's unused quote to the account. With equal version numbers it ordered a chicken and a peanut dish for a vegetarian with a peanut allergy | High     | Unused quotes stay with the guest, and an order needs the quote and the cart to hold the same dishes |
| Two chats adding an allergy at once lost one, 40 times out of 40                                                                                                 | High     | Added under a row lock                                                                               |
| `npm run lint` failed on three documents                                                                                                                         | Medium   | Formatted                                                                                            |
| Refused messages counted toward everyone's daily limit, so one person could switch Genie off                                                                     | Medium   | Only messages sent to a model count                                                                  |
| Auth errors could print a session token to the log                                                                                                               | Low      | The log keeps the first line of the message only                                                     |
| A budget of ₹0.001 or a NUL byte gave a 500                                                                                                                      | Low      | Refused with 400                                                                                     |
| "yes 👎" and "ok ❌" counted as a yes                                                                                                                            | Low      | Not a yes                                                                                            |
| "Empty the ticket" and "go over budget" still applied after the ticket changed                                                                                   | Low      | Genie asks again                                                                                     |
| 100 MB bodies and 1 MB ids were accepted                                                                                                                         | Low      | 64 KB and 64 characters                                                                              |
| "Please don't cancel my order" gave the model the cancel tool                                                                                                    | Low      | It does not                                                                                          |
| "Peanut butter" and "dairy products" were only a warning                                                                                                         | Low      | Enforced                                                                                             |
| Notes past the twentieth were kept but not shown                                                                                                                 | Low      | The oldest is forgotten                                                                              |
| Two yeses sent at once on a large order leave a question that no longer works                                                                                    | Low      | **Accepted.** Nothing is ordered, and asking again works                                             |

While fixing the second one: the profile page could be opened before an allergy was added in chat, and saving it then wiped the allergy. The save is refused now, and the page asks for a reload.

## 22 Dec 2026: the product runs end to end

Branch `feat/phase-1-commerce-mcp`, [PR 1](https://github.com/yash2484/Twiggy-Genie/pull/1).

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

**Next:** the third check and CI, group orders (built, on its own branch), dish photos, a real model and the evals, deployment.

## Dec 22, 2026: kickoff readiness

- Yash approved Option A and the priority order. The signed-in Build dashboard, as confirmed by Yash, gives the deadline as **Dec 27, 11:59 PM IST**. Target a tested release on Dec 26. Keep the link up through Jan 31, 2027. The walkthrough is required after submission.
- Local branch `build/phase-0-foundation`, baseline `501a285`: planning notes and supplied dataset only. No remote heads at preflight. No application, CI, deployment or runtime results yet.
- Dataset preflight: all six local files matched the source archive. Verified 120 restaurants, 3,000 dishes, 40 intents, stable IDs and zero orphan dishes. See [dataset evaluation](docs/DATASET_EVALUATION.md).
- Node, npm and Docker CLI available. Docker Desktop Linux engine now responds with server version 29.5.3. Use a dedicated local development database. No shared database access needed for kickoff.
- Claude in Chrome was unavailable to the Claude delegate. Dashboard deadline evidence comes from Yash's copy.
- **Phase 0 gate: INCONCLUSIVE.** No runnable importer, clean install, second seed, CI result or independent verification yet. Next: on kickoff, establish the application baseline and repeatable local seed, then prove the authenticated MCP checkout with two isolated users before UI polish.
- GitHub repository had no remote branches at preflight. Yash explicitly authorized pushing this current state; publish the initial repository branch after committing the corrected deadline/status notes.
- Opus 5.6 is not visible in the current T3 provider catalog check. Use it when the route appears; report the limitation and never silently substitute another Opus version.
