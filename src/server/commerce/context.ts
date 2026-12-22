import type { Db } from "../db/client";

export interface CommerceContext {
  db: Db;
  /** Always taken from a verified token or session, never from an argument. */
  userId: string;
  now: () => Date;
}
