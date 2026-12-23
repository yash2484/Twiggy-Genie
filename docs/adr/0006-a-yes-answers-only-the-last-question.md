# 6. A yes answers only the last question Genie asked

Status: accepted, 22 Dec 2026. [Decision 8](0008-genie-remembers-what-it-asked-about.md) extends it for questions about the ticket.

## Decision

Each conversation has one `open_question`, or none. It says what a plain "yes" would agree to: place this quote, go over the limit with this edit, or start a new ticket with this edit.

- **Only the host writes it.** The question and the message that asks it are stored in one transaction.
- **Every message closes it.** Answering, changing the subject and saying no all use it up. The host has to ask again.
- **The reply must name the message it answers.** The browser sends `reply_to`, the last Genie message on screen. A yes typed before the question arrived answers nothing.
- **Code reads the yes.** `readReply` returns yes only when the whole message is a yes, in English, Hinglish or Hindi. "Yes, make it two" is a change, so it goes to the model and gets a new quote.
- **Code acts on it.** No model runs between the yes and `place_order`.
- **A permission belongs to the ticket it was asked about.** The question stores the cart's version. The service compares it while it holds the cart's lock, and ignores `replace_cart` and `allow_over_budget` if the ticket has changed. A new budget changes the version too.

The model gets a narrower set of tools than an outside MCP client. Its cart tool has no `replace_cart` or `allow_over_budget` field, and `cancel_order` appears only when the user's own message mentions cancelling. It has no `preview_order` or `place_order`, and confirmation ids are left out of everything it reads.

## Ask or act

| Situation                                           | What Genie does                   | Decided by                                         |
| --------------------------------------------------- | --------------------------------- | -------------------------------------------------- |
| Can be undone: search, add, swap, change a quantity | Acts                              | Model                                              |
| Different answers would mean different food         | Asks once, then has to act        | Model asks, host blocks a second question in a row |
| Spends money, goes over a limit, empties a ticket   | Asks, always                      | Host                                               |
| Breaks diet or allergy                              | Refuses, and no yes can change it | Commerce service                                   |

A reply ends on one question at most. If the model asked something, the host does not add its own.

## Why

The risky moment in chat is a short word with two possible meanings. "Ok" after "it is mild, by the way" must not order food that was quoted three messages ago. Keeping one slot, and emptying it on every message, makes that a property of the data and not of the prompt.

## Limits

- `readReply` knows a list of phrases. An unusual yes costs one more message. It never costs an order nobody asked for.
- Two tabs can show different last messages. The one with the older view gets a new question, not an order.
- The Place button on the ticket does not use this slot. It sends the confirmation id of the quote it shows.
