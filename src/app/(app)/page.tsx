import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Genie } from "@/components/genie/genie";
import { openingFor } from "@/server/agent/greeting";
import { usualDishes } from "@/server/agent/memory";
import { latestConversation } from "@/server/agent/store";
import { weatherIn } from "@/server/agent/weather";
import { getDb } from "@/server/db/client";
import { withoutQueryValues } from "@/server/errors";
import { sessionUserId } from "@/server/identity/auth";
import { findProfile } from "@/server/identity/profiles";

export default async function GeniePage() {
  const db = getDb();
  const userId = await sessionUserId(await headers());
  if (!userId) redirect("/welcome");
  const now = new Date();
  const [profile, usual, latest] = await withoutQueryValues(
    Promise.all([
      findProfile(db, userId),
      usualDishes(db, userId, now),
      latestConversation(db, userId),
    ]),
  );
  if (!profile) redirect("/welcome/profile");
  const weather = await weatherIn(profile.city);
  return (
    <Genie
      conversation={latest ?? { id: crypto.randomUUID(), messages: [] }}
      {...openingFor(now, profile, usual, weather)}
    />
  );
}
