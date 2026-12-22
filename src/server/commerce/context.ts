import type { Db } from "../db/client";

export interface CommerceContext {
  db: Db;
  /** Always taken from a verified token or session, never from an argument. */
  userId: string;
  now: () => Date;
  /** The cart the user's permissions are about. Without it they are about the cart as it is. */
  cartVersion?: number;
}
