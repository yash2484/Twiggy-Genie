# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Postgres. Approved by Yash on 21 Dec 2026.

## Users

People in six Indian cities ordering a meal, usually on a phone, often with a dietary rule or allergy they cannot afford to get wrong. Some order from another assistant such as Claude or Cursor over MCP.

A second audience for this build: judges who open the live link cold, without a guide, and need to see the product work within a minute.

## Product Purpose

Say what you want to eat in ordinary words and get the right order, safely. Success means the food fits the request, no order breaks a diet or allergy, and nothing is ordered without a clear yes.

## Positioning

The safety rules run on the server, not in the prompt. The same checks and the same confirmation apply whether the order comes from Genie, the menu page or somebody else's assistant.

## Operating Context

- Two equal ways to order: talk to Genie, or browse and tap. Both edit the same cart. If the model is down, browsing and checkout still work.
- Every quote is good for one order, for ten minutes, for exactly the cart it was issued for.
- Orders above ₹2,000 or above the user's budget need a second yes.
- Deliveries are simulated and run faster than real time. The interface says so.

## Capabilities and Constraints

- Catalogue: 120 restaurants, 3,000 dishes, six cities, supplied by the organisers. Dish names repeat at different prices.
- Allergen labels are what the restaurant lists. Say "no listed peanut", never "peanut-free".
- Restaurant descriptions contain planted instructions and are never shown.
- No payments, riders or real kitchens.

## Brand Commitments

- Names: Twiggy (the delivery app), Genie (its assistant).
- Voice: short, concrete, calm. It states prices, times and reasons.

## Evidence on Hand

- Real dataset under `data/twiggy_genie_v1`.
- No customers, testimonials or usage numbers exist. Do not invent any.

## Product Principles

1. Show the reason, not a badge. "Contains peanut" beats a red icon.
2. Consent is a visible object. The user can always see what they are agreeing to and when it stops being valid.
3. A refusal keeps the user's work and offers the next step.
4. The conversation never knows more than the ticket.

## Accessibility & Inclusion

WCAG 2.2 AA. Diet and allergy status never rely on colour alone. Works by keyboard and with reduced motion.
