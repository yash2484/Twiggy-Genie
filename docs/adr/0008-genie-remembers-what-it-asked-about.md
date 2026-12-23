# 8. Genie remembers what it asked about

Status: accepted, 24 Dec 2026. Extends [3](0003-budget-is-a-limit-the-user-can-lift.md) and [6](0006-a-yes-answers-only-the-last-question.md).

## What went wrong

A real chat, with no budget in the profile:

> **User:** what is something nutritious under 400
> **Genie:** Grilled Chicken Bowl or Quinoa Salad, ₹338 each. Which one sounds good?
> **User:** add one of each and then give me a chaat type thing which is also under 400
> **Genie:** _adds one dish, refuses the other:_ That brings it to ₹676, which is ₹276 over your ₹400 limit. Add it anyway?
> **User:** its alright, add one of each
> **Genie:** _adds nothing and asks the same question again_

Three mistakes. "Under 400" was about each dish, and Genie held the whole ticket to it. The question kept only the last refused dish. The answer was a yes in plain words, and the app read only a bare "yes".

## Decision

### Two kinds of limit

| The user says                                  | It limits                         | Sent as     | It lasts                                     |
| ---------------------------------------------- | --------------------------------- | ----------- | -------------------------------------------- |
| "a dessert under 150", "under 300 each"        | The price of each dish Genie adds | `max_price` | Until a dish is added. A swap still keeps it |
| "dinner under 350", "keep the total under 500" | The whole ticket                  | `max_total` | Until the order is placed                    |
| Nothing, but the profile has a budget          | The whole ticket                  | -           | Always                                       |

Code reads the limit from the user's words. The model's own `max_total` counts only when code found no limit in them.

`max_price` is checked only when a dish is new to the ticket. "Make it two" is about a dish they already accepted.

### One question for everything that was refused

Dishes refused together are asked about together. "Together" means in one step of the model, because a dish added in a later step is usually a replacement for the refused one. The open question holds every edit, and names each dish and the new total. Dishes from two other restaurants cannot share a ticket, so a question about starting again covers only the first of them.

A reply has room for one question. If the model ended on its own, such as "Want a lassi with that?", the refused dishes are kept with it, and the next reply takes them up.

### A yes in the user's own words

This applies to questions about the ticket. Placing an order still needs a bare yes, because it spends money.

| The reply                                                                             | Read as                                                                                                   |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| "yes", "add it anyway", "its alright, add both"                                       | Yes. Code adds exactly the dishes it asked about, and no model runs                                       |
| "yes, and a coke too", "its alright, add one of each" when Genie asked about one dish | Yes to going over the limit, and more. The model does the rest, and edits in this turn may pass the limit |
| "its alright", "hmm"                                                                  | Unclear. Code asks the same thing in fewer words                                                          |
| "add a cheaper one", "is it spicy?"                                                   | Something else. The model answers, and nothing is lifted                                                  |

After "yes, and more", code checks that every dish they agreed to was tried, and adds any that the model forgot.

### If things changed in between

The permission belongs to the ticket that was on screen, as before. If the ticket changed, each edit runs without it and Genie asks again with new amounts. If one dish can no longer be added, Genie adds the others and says which one it left out and why.

## What does not change

- Diet and allergies have no override, and the commerce service checks them on every edit.
- The model still cannot set `allow_over_budget` or `replace_cart`, and still never sees a confirmation id.
- Every order needs a fresh quote and a yes to it. An order over a limit or above ₹2,000 needs two.

## Cost

After "yes, and more", the model picks the edits while the limit is lifted, so it could put something on the ticket the user did not mean. That costs a tap to undo. It cannot order.
