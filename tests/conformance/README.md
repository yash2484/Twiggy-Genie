# Conformance suite

Black-box tests of the MCP server and the eval token endpoint, standing in for the judges' hidden tasks. Everything goes over HTTP. Nothing imports `src/server` or opens the database.

## Run

```sh
npm run test:conformance                                    # http://localhost:3000
BASE_URL=https://your-deployment npm run test:conformance   # a deployment
npm run test:conformance -- --tags-filter='!slow'           # skip the two simulator tests
npm run test:conformance:unit                               # the suite's own helpers, no server
```

In PowerShell, set the URL first: `$env:BASE_URL = "https://your-deployment"`.

A full run mints a few hundred users on the target. `npm test` does not pick these files up.

## Layout

- `oracle/` reads the dataset JSON and works out, with its own code, what is allowed, what a cart costs and the ETA. It borrows only the city-centre coordinates from `src/domain`.
- `support/` mints users, connects a real MCP client and reads results.
- `*.test.ts` are the rules, one file per area. `unit/` tests the oracle and helpers.

## Readings the contract leaves open

The tests take these positions. If the server differs on purpose, change the test and write the decision down.

| Question                             | What the tests expect                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Error text of a failed tool          | JSON `{code, message, details}`, alone, inside a sentence, or under `error`                                   |
| Does `query` match restaurant names? | It may widen counts. It never creates a match where no dish name has the words (Delhi has no chicken biryani) |
| What is `cuisine`?                   | The restaurant's cuisine field                                                                                |
| `excluded` counts                    | With `total_dishes` they add up to every dish in the city                                                     |
| Over budget                          | Strictly greater. A cart at the limit is fine                                                                 |
| `max_total`                          | Stays on the cart until it is ordered, and is not saved by a refused edit                                     |
| `blocked_reasons`                    | Every reason, not only the first                                                                              |
| Menu of another city                 | An error, or nothing orderable                                                                                |
| Cancel twice                         | Succeeds again, or `ORDER_NOT_CANCELLABLE`                                                                    |
| Allergy the data cannot check        | Named in search `warnings`                                                                                    |

Not covered: quote expiry after 10 minutes, `sort`, and staleness from a profile, price or opening change, because no API can cause those.
