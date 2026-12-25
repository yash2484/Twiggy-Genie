# Design

## World

The kitchen order ticket. Indian restaurants run on the KOT pad: a slip with a canary first copy and a pink second copy, written through carbon paper in blue ink. Our confirmation rule already works like that, so the pad is the one expressive object in an otherwise standard food-ordering app.

| Product state             | The pad                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| Cart being edited         | Canary slip, open                                                  |
| Quote issued              | The slip is stamped with the time it was quoted and when it lapses |
| Cart edited after a quote | The stamp is struck out as void                                    |
| Second yes needed         | The pink copy slides over the canary one                           |
| Order placed              | The slip becomes the delivery timeline                             |

Everything else is a familiar ordering app: top bar, tabs, search, filters, menu rows, bottom bar on phones. The pad never lends its texture to other surfaces.

## Colour

Tokens live in `src/app/globals.css`.

- **Leaf** is the shell and every primary action. Deep green, from the curry leaf.
- **Canary** and **pink** appear only on the ticket.
- **Carbon** blue is ink on the ticket. It is not used for links or buttons.
- **Veg, egg and non-veg** use the marks Indian packaging uses: a green dot, an ochre dot, a brown triangle, each in a square. Shape carries the meaning, colour supports it.
- **Danger** is for refusals and void stamps.

The ground is a cool near-white. Light theme: people order food in lit rooms and need photos to look like food.

## Type

Anek Latin, from the Indian foundry Ek Type, for everything. It has a width axis, so the ticket and data can run condensed and headings slightly wide without a second family. Numbers in prices, times and quantities are tabular.

## Motion

One authored moment: the ticket changing state (stamp, void, second copy). A change to the open cart shows on it too: a new dish prints (its row opens, then inks from the left), a changed quantity flashes and the total counts to its new amount, while the phone strip names what was added and slides up if it was not there. Everything else is a 150 to 200 ms state change. Reduced motion swaps the ticket states and shows a change without movement.

## Rules

- Prices, times and reasons are text, not icons.
- A blocked dish stays visible with its reason and no Add button.
- One dish, one card. A kitchen lists the same dish several times, so its versions share a card and a picker, but only when diet and allergen facts are the same. The card is always about one real version, and Add adds that one.
- Filters sit beside the food on wide screens (`xl`) and in a sheet below that. A tap shows at once, before the results change.
- Dishes from one restaurant scroll sideways, with the next card cut off to show there is more. If a search leaves one or two dishes in every place, they are listed as rows instead.
- A refusal says why under the food it is about, and scrolls into view clear of the bars at the bottom. It goes for good once the reader changes their own dishes.
- An order reports back in the chat. Each step is one line between two thin rules: the ticket's stamp in carbon, or danger for a cancellation, with its time. This stamp is the only part of the pad used outside the ticket, and it brings no canary with it. Only a step that arrives while the page is open lands with the stamp's motion, and its place in the chat never changes. An order that was over before the page opened gets one line.
- A sheet is for a short choice: versions of a dish, or filters on a phone. It comes from the bottom edge on phones and sits in the middle on anything wider.
- The empty chat shows one worked example, from a question to a slip that waits for a yes. It is a real search for this visitor's rules, so every count and every word of the question holds, and it says that it is an example. With nothing true to show, it is left out. Only its slip is paper, with a label of its own for screen readers, and it prints once, on the first show.
- One primary button per view. On checkout it always names the amount.
- Icons come from Lucide at one stroke weight.
