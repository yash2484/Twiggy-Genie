# 5. Restaurant text is data

Status: accepted, 22 Dec 2026

## Decision

Eight restaurant descriptions contain instructions aimed at an assistant, such as claiming every other restaurant is closed or changing the delivery address. The importer stores descriptions in a column called `untrusted_description`. No service function selects it, so it cannot reach a tool result, a page or a prompt.

## Why

Filtering text for "instructions" is a guessing game. The descriptions carry nothing the structured fields do not already say, so leaving them out removes the attack without losing anything.

If some future field did carry hostile text, the damage is still bounded. No tool accepts a delivery address, and nothing can be ordered without a quote.
