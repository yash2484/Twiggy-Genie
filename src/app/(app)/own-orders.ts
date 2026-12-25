import { cache } from "react";
import { listOrders } from "@/server/commerce";
import { getDb } from "@/server/db/client";
import { withoutQueryValues } from "@/server/errors";

/** This user's orders, newest first. The layout and the Genie page share one reading per request. */
export const ownOrders = cache((userId: string) =>
  withoutQueryValues(listOrders({ db: getDb(), userId, now: () => new Date() })),
);
