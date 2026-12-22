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

One authored moment: the ticket changing state (stamp, void, second copy). Everything else is a 150 to 200 ms state change. Reduced motion swaps the ticket states without movement.

## Rules

- Prices, times and reasons are text, not icons.
- A blocked dish stays visible with its reason and no Add button.
- One primary button per view. On checkout it always names the amount.
- Icons come from Lucide at one stroke weight.
