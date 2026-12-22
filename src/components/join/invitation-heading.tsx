import type { Invitation } from "@/contract/group";

/** Guests have no name, so the sentence has to work without one. */
export function hostWord(name: string | null): { start: string; middle: string } {
  return name ? { start: name, middle: name } : { start: "Your friend", middle: "your friend" };
}

export function InvitationHeading({
  host_name,
  restaurant,
}: {
  host_name: Invitation["host_name"];
  restaurant: { name: string } | null;
}) {
  const host = hostWord(host_name);
  return (
    <>
      <h1 className="wrap-anywhere text-3xl sm:text-4xl">
        {restaurant
          ? `${host.start} is ordering from ${restaurant.name}`
          : `${host.start} wants to order with you`}
      </h1>
      <p className="mt-3 max-w-prose text-ink-soft text-lg leading-snug">
        Pick your own dishes. They go on one order, which {host.middle} places and pays for.
      </p>
    </>
  );
}
