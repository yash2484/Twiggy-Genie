"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { ApiError, api } from "@/client/api";
import { type PickDish, useJoinedGroup } from "@/client/use-joined-group";
import { type JoinedGroup, MAX_FRIEND_NAME } from "@/contract/group";
import type { Dish, OrderStatus } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import type { AddDish } from "../food/add-control";
import { DishRow } from "../food/dish-row";
import { MenuBody, MenuSkeleton } from "../food/menu-body";
import { Dock } from "../shell/dock";
import { TicketAside } from "../shell/ticket-dock";
import { TicketSheet } from "../shell/ticket-sheet";
import { Button, buttonClass } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";
import { LinkEnded, OwnLink } from "./ended";
import { FriendSlip, OrderedSlip } from "./friend-slip";
import { hostWord, InvitationHeading } from "./invitation-heading";
import { JoinColumn } from "./join-shell";

/** A friend's side of a group order, from giving a name to following the delivery. */
export function GroupOrder({
  code,
  name,
  allergens,
}: {
  code: string;
  /** From their account. Null for guests. */
  name: string | null;
  allergens: readonly Allergen[];
}) {
  const { group, error, refetch, apply, pick, leftBehind } = useJoinedGroup(code);

  if (!group) {
    if (!error) return <MenuSkeleton />;
    if (error instanceof ApiError && error.code === "GROUP_NOT_FOUND") return <LinkEnded />;
    if (error instanceof ApiError && error.code === "OWN_GROUP") return <OwnLink />;
    return (
      <JoinColumn>
        <Notice
          title="We could not open this group"
          action={<Button onClick={() => refetch()}>Try again</Button>}
        >
          {error.message}
        </Notice>
      </JoinColumn>
    );
  }

  if (group.joined_as === null) {
    return <NameForm code={code} group={group} name={name} onJoined={apply} />;
  }

  if (group.state === "ordered") {
    return (
      <JoinColumn>
        <div className="mx-auto max-w-sm">
          <h1 className="mb-6 text-3xl">{orderedTitle(group.order?.status)}</h1>
          <OrderedSlip group={group} />
          <Link href="/" className={`${buttonClass("secondary")} mt-8 w-full`}>
            Order something yourself
          </Link>
        </div>
      </JoinColumn>
    );
  }

  const host = hostWord(group.host_name);
  const { restaurant } = group;
  const slip = <FriendSlip group={group} pick={pick} leftBehind={leftBehind} />;
  const count = group.mine.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <>
      <div className="mx-auto flex w-full max-w-[84rem] flex-1">
        <main className="min-w-0 flex-1 px-4 pt-5 pb-16 sm:px-6">
          {restaurant ? (
            <MenuBody
              restaurant={restaurant}
              away={
                restaurant.travel_minutes === null
                  ? `does not deliver to ${host.middle} now`
                  : `${restaurant.travel_minutes} min from ${host.middle}`
              }
              intro={
                <p className="wrap-anywhere mt-3 max-w-prose">
                  You are picking as <span className="font-semibold">{group.joined_as}</span>.{" "}
                  {host.start} places one order for everyone.
                </p>
              }
              dishes={group.dishes}
              warnings={group.warnings}
              renderDish={(dish) => (
                <PickedDish
                  key={dish.dish_id}
                  dish={dish}
                  avoid={allergens}
                  group={group}
                  pick={pick}
                />
              )}
            />
          ) : (
            <Notice title={`${host.start} has not chosen a restaurant yet`}>
              The menu shows up here as soon as they add their first dish. You can leave this page
              open.
            </Notice>
          )}
        </main>
        <TicketAside>{slip}</TicketAside>
      </div>
      <Dock>
        <TicketSheet
          strip={
            count > 0
              ? {
                  label: `${count} ${count === 1 ? "dish" : "dishes"} picked`,
                  amount: group.total,
                }
              : leftBehind && { label: "Your dishes came off", amount: null }
          }
        >
          {slip}
        </TicketSheet>
      </Dock>
    </>
  );
}

function orderedTitle(status: OrderStatus | undefined): string {
  if (status === "CANCELLED") return "The order was cancelled";
  if (status === "DELIVERED") return "The food has arrived";
  return "The order is placed";
}

/** Adds to the friend's own list. Refusals here have no way around them, only a reason. */
function usePick(dish: Dish, group: JoinedGroup, pick: PickDish): AddDish {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const quantity = group.mine.find((item) => item.dish_id === dish.dish_id)?.quantity ?? 0;

  async function setQuantity(next: number) {
    setPending(true);
    setMessage(null);
    const refusal = await pick({ dish_id: dish.dish_id, quantity: next });
    setPending(false);
    setMessage(refusal?.message ?? null);
  }

  return {
    quantity,
    pending,
    refusal: message === null ? null : { message, wayForward: null },
    add: () => setQuantity(quantity + 1),
    setQuantity,
    dismiss: () => setMessage(null),
  };
}

function PickedDish({
  dish,
  avoid,
  group,
  pick,
}: {
  dish: Dish;
  avoid: readonly Allergen[];
  group: JoinedGroup;
  pick: PickDish;
}) {
  return <DishRow dish={dish} avoid={avoid} add={usePick(dish, group, pick)} />;
}

function NameForm({
  code,
  group,
  name,
  onJoined,
}: {
  code: string;
  group: JoinedGroup;
  name: string | null;
  onJoined: (group: JoinedGroup) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const host = hostWord(group.host_name);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wanted = String(new FormData(event.currentTarget).get("name"));
    setPending(true);
    setError(null);
    try {
      await onJoined(await api.join(code, { name: wanted }));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Something went wrong. Try again.");
      setPending(false);
    }
  }

  return (
    <JoinColumn>
      <InvitationHeading {...group} />
      <form onSubmit={submit} className="mt-9 max-w-md space-y-6">
        <Field
          label="Your name"
          name="name"
          defaultValue={name?.slice(0, MAX_FRIEND_NAME)}
          maxLength={MAX_FRIEND_NAME}
          autoComplete="given-name"
          required
          error={error}
          hint={`${host.start} sees it next to your dishes, but not your food rules.`}
        />
        <Button type="submit" size="lg" pending={pending}>
          See the menu
        </Button>
      </form>
    </JoinColumn>
  );
}
