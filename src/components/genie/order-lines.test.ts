import { describe, expect, it } from "vitest";
import type { GenieMessage } from "@/contract/chat";
import type { Order } from "@/contract/tools";
import { buildSchedule, orderProgress } from "@/server/commerce/schedule";
import { furthest, type Heard, hear, orderLines, ordersForChat } from "./order-lines";

const START = Date.parse("2026-12-25T14:00:00.000Z");
/** Seconds since the chat began. */
const at = (seconds: number) => new Date(START + seconds * 1000);

/**
 * Accepted after 15 seconds, preparing after 60, out for delivery after 160, delivered after 260.
 * `now` is when the server was asked.
 */
function order(
  id: string,
  { placed, now, cancelled }: { placed: number; now: number; cancelled?: number },
): Order {
  const cancelledAt = cancelled === undefined ? null : at(cancelled);
  return {
    order_id: id,
    ...orderProgress({ ...buildSchedule(at(placed), 20, 20), cancelledAt }, at(now)),
    restaurant_id: `r_${id}`,
    restaurant_name: `Kitchen ${id}`,
    items: [],
    total: 124,
    deliver_to: { city: "Pune", address: "1 Test Road" },
    placed_at: at(placed).toISOString(),
    eta_minutes: 40,
    simulated: true,
  };
}

const message = (
  id: string,
  role: GenieMessage["role"],
  seconds: number | null,
  reports?: string,
): GenieMessage => ({
  id,
  role,
  parts: [
    { type: "text", text: id },
    ...(reports ? [{ type: "data-order" as const, data: { order_id: reports } }] : []),
  ],
  ...(seconds !== null && { metadata: { at: at(seconds).toISOString() } }),
});

/** What someone sees who opens the page now. */
function onLoad(messages: GenieMessage[], orders: Order[]) {
  return orderLines({ messages, orders, heard: hear(null, orders, messages), writing: false });
}

/** A page that stays open while messages and orders change. */
function openPage(orders: Order[] = [], loaded: GenieMessage[] = []) {
  let heard: Heard = hear(null, orders, loaded);
  return (messages: GenieMessage[], next: Order[], writing = false) => {
    heard = hear(heard, next, messages);
    return orderLines({ messages, orders: next, heard, writing });
  };
}

const places = (lines: ReturnType<typeof orderLines>) =>
  lines.map(({ after, status }) => `${after}: ${status}`);

const chat = [message("ask", "user", 0), message("answer", "assistant", 5)];

describe("which steps the chat shows", () => {
  it("shows every step that has happened, and none that has not", () => {
    expect(places(onLoad(chat, [order("A", { placed: 10, now: 100 })]))).toEqual([
      "answer: PLACED",
      "answer: ACCEPTED",
      "answer: PREPARING",
    ]);
  });

  it("shows nothing in an empty chat", () => {
    expect(onLoad([], [order("A", { placed: 10, now: 100 })])).toEqual([]);
  });

  it("shows only the later steps of an order placed before the chat began", () => {
    expect(places(onLoad(chat, [order("A", { placed: -30, now: 100 })]))).toEqual([
      "answer: PREPARING",
    ]);
  });

  it("shows nothing of an old order that Genie looks up", () => {
    const page = openPage();
    page(chat, []);
    const asked = [
      ...chat,
      message("where", "user", null),
      message("there", "assistant", 300, "A"),
    ];
    expect(page(asked, [order("A", { placed: -9000, now: 300 })])).toEqual([]);
  });

  it("shows nothing until the server has said when a new chat began", () => {
    const page = openPage([order("A", { placed: -10, now: 2 })]);
    const moved = [order("A", { placed: -10, now: 6 })];
    const asked = [message("ask", "user", null)];
    expect(page(asked, moved, true)).toEqual([]);
    expect(places(page([...asked, message("answer", "assistant", 3)], moved, true))).toEqual([
      "answer: ACCEPTED",
    ]);
  });

  it("leaves out steps that landed on the start screen, before the first message", () => {
    const page = openPage([order("A", { placed: -100, now: -90 })]);
    page([], [order("A", { placed: -100, now: -80 })]);
    const lines = page(
      [message("ask", "user", null), message("answer", "assistant", 0)],
      [order("A", { placed: -100, now: 61 })],
    );
    expect(places(lines)).toEqual(["answer: OUT_FOR_DELIVERY"]);
  });

  it("shows a cancellation after the steps before it", () => {
    const page = openPage();
    page(chat, [order("A", { placed: 10, now: 30 })]);
    expect(places(page(chat, [order("A", { placed: 10, now: 40, cancelled: 40 })]))).toEqual([
      "answer: PLACED",
      "answer: ACCEPTED",
      "answer: CANCELLED",
    ]);
  });
});

describe("an order that was over when the page loaded", () => {
  it("is one line, with the restaurant", () => {
    const [line, ...rest] = onLoad(chat, [order("A", { placed: 10, now: 900 })]);
    expect(rest).toEqual([]);
    expect(line).toMatchObject({
      status: "DELIVERED",
      restaurant: "Kitchen A",
      named: true,
      brief: true,
      live: false,
    });
  });

  it("shows that it was cancelled", () => {
    const lines = onLoad(chat, [order("A", { placed: 10, now: 900, cancelled: 30 })]);
    expect(places(lines)).toEqual(["answer: CANCELLED"]);
  });

  it("is one line too when it was placed elsewhere and Genie finds it already over", () => {
    const page = openPage();
    page(chat, []);
    expect(places(page(chat, [order("A", { placed: 10, now: 900 })]))).toEqual([
      "answer: DELIVERED",
    ]);
  });

  it("keeps all its lines when it ends while the page is open", () => {
    const page = openPage([order("A", { placed: 10, now: 200 })]);
    expect(places(page(chat, [order("A", { placed: 10, now: 900 })]))).toEqual([
      "answer: PLACED",
      "answer: ACCEPTED",
      "answer: PREPARING",
      "answer: OUT_FOR_DELIVERY",
      "answer: DELIVERED",
    ]);
  });
});

describe("the line that says an order was placed", () => {
  it("names the restaurant and the total", () => {
    const [line] = onLoad(chat, [order("A", { placed: 10, now: 11 })]);
    expect(line).toMatchObject({
      status: "PLACED",
      restaurant: "Kitchen A",
      named: true,
      total: 124,
    });
  });

  it("is left out when a message reports the order", () => {
    const placedByGenie = [message("yes", "user", 0), message("placed", "assistant", 4, "A")];
    expect(places(onLoad(placedByGenie, [order("A", { placed: 2, now: 20 })]))).toEqual([
      "placed: ACCEPTED",
    ]);
  });

  it("is still shown when only another order is reported", () => {
    const other = [message("yes", "user", 0), message("placed", "assistant", 4, "B")];
    expect(places(onLoad(other, [order("A", { placed: 10, now: 11 })]))).toEqual([
      "placed: PLACED",
    ]);
  });

  it("waits for the reply being written, which may be the one that reports it", () => {
    const page = openPage();
    const yes = message("yes", "user", null);
    const orders = [order("A", { placed: 2, now: 3 })];
    expect(page([yes, message("placed", "assistant", 0)], orders, true)).toEqual([]);
    expect(page([yes, message("placed", "assistant", 0, "A")], orders, false)).toEqual([]);
  });

  it("appears after that reply when the order came from the ticket's own button", () => {
    const page = openPage();
    const orders = [order("A", { placed: 8, now: 9 })];
    expect(page(chat, orders, true)).toEqual([]);
    expect(places(page(chat, orders))).toEqual(["answer: PLACED"]);
  });

  it("does not vanish from the screen when Genie is asked about the order later", () => {
    const page = openPage();
    page(chat, [order("A", { placed: 10, now: 11 })]);
    const asked = [...chat, message("where", "user", null), message("there", "assistant", 20, "A")];
    expect(places(page(asked, [order("A", { placed: 10, now: 30 })]))).toEqual([
      "answer: PLACED",
      "there: ACCEPTED",
    ]);
  });

  it("does not vanish then either when it was there from the start", () => {
    const orders = [order("A", { placed: 10, now: 11 })];
    const page = openPage(orders, chat);
    const asked = [...chat, message("where", "user", null), message("there", "assistant", 20, "A")];
    expect(places(page(asked, orders))).toEqual(["answer: PLACED"]);
  });

  it("is still there on a page opened after Genie was asked about the order", () => {
    const asked = [...chat, message("where", "user", 20), message("there", "assistant", 22, "A")];
    expect(places(onLoad(asked, [order("A", { placed: 10, now: 30 })]))).toEqual([
      "answer: PLACED",
      "there: ACCEPTED",
    ]);
  });
});

describe("where a step sits", () => {
  const longer = [
    ...chat,
    message("more", "user", 40),
    message("reply", "assistant", 80),
    message("last", "user", 200),
  ];

  it("follows server times when the page loads", () => {
    expect(places(onLoad(longer, [order("A", { placed: 10, now: 240 })]))).toEqual([
      "answer: PLACED",
      "answer: ACCEPTED",
      // The reply to "more" was being written, so the step comes after it, as it did live.
      "reply: PREPARING",
      "reply: OUT_FOR_DELIVERY",
    ]);
  });

  it("goes after the last message when it arrives, and stays there", () => {
    const page = openPage();
    page(chat, [order("A", { placed: 10, now: 11 })]);
    const accepted = [order("A", { placed: 10, now: 26 })];
    const before = places(page(chat, accepted));
    const more = [...chat, message("more", "user", null), message("reply", "assistant", 40)];
    expect(places(page(more, accepted))).toEqual(before);
    expect(before).toEqual(["answer: PLACED", "answer: ACCEPTED"]);
  });

  it("takes the same place after a reload as it had when it arrived under a reply", () => {
    const page = openPage();
    page([message("yes", "user", null)], []);
    const live = [message("yes", "user", null), message("placed", "assistant", 0, "A")];
    page(live, [order("A", { placed: 2, now: 3 })], true);
    const accepted = [order("A", { placed: 2, now: 18 })];
    const seen = places(page(live, accepted, true));
    const stored = [message("yes", "user", 0), message("placed", "assistant", 25, "A")];
    expect(seen).toEqual(["placed: ACCEPTED"]);
    expect(places(onLoad(stored, accepted))).toEqual(seen);
  });

  it("goes under the reply that comes when it arrives while Genie is still thinking", () => {
    const page = openPage([order("A", { placed: -10, now: 1 })]);
    const thinking = [...chat, message("more", "user", null)];
    const accepted = [order("A", { placed: -10, now: 6 })];
    expect(places(page(thinking, accepted, true))).toEqual(["more: ACCEPTED"]);
    const answered = [...thinking, message("reply", "assistant", 6)];
    expect(places(page(answered, accepted, true))).toEqual(["reply: ACCEPTED"]);
  });

  it("keeps steps that arrive together in the order they happened, across orders", () => {
    const page = openPage([
      order("A", { placed: 10, now: 26 }),
      order("B", { placed: 20, now: 26 }),
    ]);
    const awake = page(chat, [
      order("A", { placed: 10, now: 100 }),
      order("B", { placed: 20, now: 100 }),
    ]);
    expect(awake.map(({ key }) => key)).toEqual([
      "A:PLACED",
      "B:PLACED",
      "A:ACCEPTED",
      "B:ACCEPTED",
      "A:PREPARING",
      "B:PREPARING",
    ]);
  });

  it("works when the oldest message loaded is a reply", () => {
    const cut = [message("reply", "assistant", 0), message("last", "user", 50)];
    expect(places(onLoad(cut, [order("A", { placed: 1, now: 2 })]))).toEqual(["reply: PLACED"]);
  });
});

describe("telling orders and news apart", () => {
  it("names the restaurant only once steps of two orders are shown", () => {
    const page = openPage();
    page(chat, [order("A", { placed: 10, now: 11 })]);
    const one = page(chat, [order("A", { placed: 10, now: 26 })]);
    expect(one.map(({ named }) => named)).toEqual([true, false]);
    const two = page(chat, [
      order("A", { placed: 10, now: 30 }),
      order("B", { placed: 29, now: 30 }),
    ]);
    expect(two.map(({ named }) => named)).toEqual([true, true, true]);
  });

  it("does not count an order that has nothing in this chat", () => {
    const lines = onLoad(chat, [
      order("A", { placed: -30, now: 40 }),
      order("OLD", { placed: -9000, now: 40 }),
    ]);
    expect(lines.map(({ named }) => named)).toEqual([false]);
  });

  it("marks only what arrived while the page was open", () => {
    const page = openPage([order("A", { placed: 10, now: 26 })]);
    const lines = page(chat, [order("A", { placed: 10, now: 71 })]);
    expect(lines.map(({ status, live }) => [status, live])).toEqual([
      ["PLACED", false],
      ["ACCEPTED", false],
      ["PREPARING", true],
    ]);
  });

  it("changes nothing when it hears the same news again", () => {
    const orders = [order("A", { placed: 10, now: 26 })];
    const heard = hear(null, orders, chat);
    expect(hear(heard, orders, chat)).toBe(heard);
  });
});

describe("the orders a page starts with", () => {
  const moving = order("MOVING", { placed: -30, now: 100 });
  const during = order("DURING", { placed: -200, now: 100 });
  const before = order("BEFORE", { placed: -900, now: 100 });

  it("are the moving ones and those with a step in this chat", () => {
    expect(ordersForChat([moving, during, before], chat)).toEqual([moving, during]);
  });

  it("are only the moving ones for an empty chat", () => {
    expect(ordersForChat([moving, during, before], [])).toEqual([moving]);
  });
});

describe("furthest", () => {
  const early = order("A", { placed: 0, now: 1 });
  const later = order("A", { placed: 0, now: 70 });
  const cancelled = order("A", { placed: 0, now: 70, cancelled: 5 });

  it("picks the copy that knows more, whichever comes first", () => {
    expect(furthest(early, later)).toBe(later);
    expect(furthest(later, early)).toBe(later);
  });

  it("takes a cancellation over any number of steps", () => {
    expect(furthest(later, cancelled)).toBe(cancelled);
    expect(furthest(cancelled, later)).toBe(cancelled);
  });
});
