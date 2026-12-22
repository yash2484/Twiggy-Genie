import { getDb } from "@/server/db/client";
import { dishes, restaurants } from "@/server/db/schema";
import { logUnexpected } from "@/server/errors";

export const dynamic = "force-dynamic";

/** Readiness, not just liveness: the app is only useful once the catalogue is loaded. */
export async function GET() {
  try {
    const db = getDb();
    const [restaurantCount, dishCount] = await Promise.all([
      db.$count(restaurants),
      db.$count(dishes),
    ]);
    const ready = restaurantCount > 0 && dishCount > 0;
    return Response.json(
      { status: ready ? "ok" : "unseeded", restaurants: restaurantCount, dishes: dishCount },
      { status: ready ? 200 : 503 },
    );
  } catch (error) {
    logUnexpected("the health check", error);
    return Response.json({ status: "database_unavailable" }, { status: 503 });
  }
}
