# 7. A group order is one cart with friends' dishes on it

Status: accepted, 22 Dec 2026

## Decision

A host shares a link to their cart. Friends open it under their own account or guest account and pick from the same restaurant. The host sees every dish, previews once and places one order.

- **Friends' picks have their own table.** `cart_items` stays the host's. The cart loads both under one row lock, so the view, the quote and the order all cover the same dishes.
- **A pick is an edit.** It locks the host's cart and raises its version, which voids an open quote like any edit by the host.
- **Each dish is checked against the person who picked it.** Their diet and allergies are read again at preview and at placement. City, distance and ETA are the host's.
- **The host's limit covers the host's own dishes.** The second yes above ₹2,000 counts the whole order.
- **The host is told that a friend's dish stopped fitting, never why.** Diet and allergies share one code, `FRIEND_RULES_CONFLICT`, because two codes would give the reason away.
- **A friend sees their own dishes, the menu and the progress of the order.** Error messages follow the same rule. They do not name the host's city, for example.
- **A link works for 24 hours, or until the host closes the group or orders.** When it runs out, the picks leave the cart too, so every dish on the cart belongs to someone who can still take it off. All dead links get the same answer.
- **Members can still open the link after the order**, to see their dishes and follow the delivery. To everyone else it is dead.
- **The link says who sent it before anyone signs in.** Someone new sees the host's name and the restaurant, then gives a name, a diet and allergies in one form, which makes them a guest. A guest host has no name, so the page says "your friend".
- **The screens ask every four seconds while a group is open.** A pick can come from any phone, and the polls stop when the group ends. The host's ticket drops its quote as soon as it reads a cart with other dishes on it. The server refuses that quote either way.
- **There is no new MCP tool.** Friends' dishes appear in `view_cart`, `preview_order` and the order with `for: "Asha"`.

## Why

One cart with one version means one set of rules. Placing an order already refuses a quote whose cart has changed. A pick that arrives during the order either gets in first and voids it, or finds the group closed. No friend can be missing from an order that shows them, or be charged for by surprise.

Food rules are health data. The host needs to know which dish to talk about, and the friend can say the rest.

A name is typed by a stranger and ends up near a language model. The cart is part of Genie's system prompt, so there it says "a friend's" and leaves the name out.

## Limits

- **ETA hints at distance.** Friends see the host's delivery time. It tells them how far the host is from the restaurant, to about 400 metres, and not in which direction. A host who moves the group through several restaurants gives away more.
- **The host sees what a dish contains.** With only a few labels on it, they can guess which one was the problem.
- **The code is the invitation.** Whoever has it can join until the group is full. A friend who was removed can come back. Closing the group is what stops them.
- **Joining needs food rules.** Someone without a profile is told `PROFILE_REQUIRED` and sets one up first.
- **A guest host who signs up loses an open group**, together with the unfinished cart. A guest friend keeps their place and dishes.
- **Genie's model can still read a name in the conversation.** When a friend's dish stops fitting, Genie tells the host whose it is, and that sentence stays in the chat history. It is never part of the instructions.
- **Nobody splits the bill.** The host pays for everything.
