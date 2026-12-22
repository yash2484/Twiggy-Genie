"use client";

import { useState } from "react";
import type { PickDish } from "@/client/use-joined-group";
import type { JoinedGroup } from "@/contract/group";
import { price } from "../food/format";
import { VegMark } from "../food/veg-mark";
import { OrderTimeline } from "../ticket/order-timeline";
import { Lines, Problem, Slip, Total } from "../ticket/slip";
import { Stepper } from "../ui/stepper";
import { hostWord } from "./invitation-heading";

/** The friend's part of the ticket. It has no order button, because only the host can order. */
export function FriendSlip({
  group,
  pick,
  leftBehind,
}: {
  group: JoinedGroup;
  pick: PickDish;
  leftBehind: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const host = hostWord(group.host_name);

  async function setQuantity(dishId: string, quantity: number) {
    setBusy(true);
    setProblem(null);
    const refusal = await pick({ dish_id: dishId, quantity });
    setBusy(false);
    setProblem(refusal?.message ?? null);
  }

  return (
    <Slip title="Your dishes">
      {leftBehind && (
        <p role="status" className="mb-3 text-danger text-sm leading-snug">
          {host.start} moved the order away from {leftBehind}, so your dishes from there came off.
        </p>
      )}
      {group.mine.length === 0 ? (
        <div className="flex min-h-36 flex-col justify-center gap-1.5">
          <p className="font-semibold text-xl leading-tight">Nothing picked yet</p>
          <p className="text-carbon-soft">What you add goes straight onto the shared order.</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-dashed divide-carbon/25">
            {group.mine.map((item) => (
              <li key={item.dish_id} className="flex items-start gap-3 py-3 first:pt-0">
                <VegMark type={item.veg_type} className="mt-0.5" />
                <p className="min-w-0 flex-1 font-medium leading-snug">{item.name}</p>
                <div className="flex flex-col items-end gap-1.5">
                  <span className="numeric font-semibold leading-snug">
                    {price(item.line_total)}
                  </span>
                  <Stepper
                    tone="carbon"
                    itemName={item.name}
                    quantity={item.quantity}
                    disabled={busy}
                    onChange={(quantity) => setQuantity(item.dish_id, quantity)}
                  />
                </div>
              </li>
            ))}
          </ul>
          <Total label="Your part" amount={group.total} note={null} />
          <p className="mt-3 leading-snug">
            {host.start} has these on their ticket. You can change them until they order.
          </p>
        </>
      )}
      {problem && <Problem>{problem}</Problem>}
    </Slip>
  );
}

export function OrderedSlip({ group }: { group: JoinedGroup }) {
  const host = hostWord(group.host_name);
  return (
    <Slip title={group.restaurant?.name ?? "The order"}>
      {group.order && <OrderTimeline order={group.order} to={host.middle} />}
      <div className="mt-4 border-carbon/25 border-t border-dashed pt-3.5">
        {group.mine.length > 0 ? (
          <Lines items={group.mine} />
        ) : (
          <p className="text-carbon-soft">You had no dishes on this one.</p>
        )}
      </div>
      {group.mine.length > 0 && <Total label="Your part" amount={group.total} note={null} />}
    </Slip>
  );
}
