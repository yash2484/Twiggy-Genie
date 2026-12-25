import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Genie } from "@/components/genie/genie";
import { ordersForChat } from "@/components/genie/order-lines";
import { openingFor } from "@/server/agent/greeting";
import { usualDishes } from "@/server/agent/memory";
import { latestConversation } from "@/server/agent/store";
import { weatherIn } from "@/server/agent/weather";
import { workedExample } from "@/server/agent/worked-example";
import { getDb } from "@/server/db/client";
import { withoutQueryValues } from "@/server/errors";
import { sessionUserId } from "@/server/identity/auth";
import { findProfile } from "@/server/identity/profiles";
import { ownOrders } from "./own-orders";

export default async function GeniePage() {
  const db = getDb();
  const userId = await sessionUserId(await headers());
  if (!userId) redirect("/welcome");
  const now = new Date();
  const [profile, usual, latest, orders] = await withoutQueryValues(
    Promise.all([
      findProfile(db, userId),
      usualDishes(db, userId, now),
      latestConversation(db, userId),
      ownOrders(userId),
    ]),
  );
  if (!profile) redirect("/welcome/profile");
  const weather = await weatherIn(profile.city);
  const { example, ...opening } = openingFor(now, profile, usual, weather);
  return (
    <Genie
      chat={{
        ...(latest ?? { id: crypto.randomUUID(), messages: [] }),
        loadedAt: now.getTime(),
      }}
      orders={ordersForChat(orders, latest?.messages ?? [])}
      {...opening}
      example={{
        question: example.question,
        // Not awaited, so the page is there before the search is done.
        worked: workedExample({ db, userId, now: () => now }, example, profile),
      }}
    />
  );
}
