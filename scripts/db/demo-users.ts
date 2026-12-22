import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { getAuth } from "@/server/identity/auth";
import { profileInputSchema, saveProfile } from "@/server/identity/profiles";
import { GUEST_PRESETS } from "../../src/components/account/presets";

/** Published in the README on purpose. These accounts hold nothing, and nothing real is ordered. */
const PASSWORD = "twiggy-demo-2026";
const EMAILS = ["veg@twiggy.example", "jain@twiggy.example", "everything@twiggy.example"];

/** Creates the README's test logins, or puts their food rules back if somebody changed them. */
const db = getDb();
for (const [index, email] of EMAILS.entries()) {
  const preset = GUEST_PRESETS[index];
  if (!preset) throw new Error(`No preset for ${email}`);
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  const userId =
    existing?.id ??
    (await getAuth().api.signUpEmail({ body: { email, password: PASSWORD, name: preset.title } }))
      .user.id;
  await saveProfile(db, userId, profileInputSchema.parse(preset.profile));
  console.log(`${existing ? "Reset" : "Created"} ${email}: ${preset.title}`);
}
process.exit(0);
