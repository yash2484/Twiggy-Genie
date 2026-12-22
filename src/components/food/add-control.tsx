"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import type { ApiError } from "@/client/api";
import { useTicket } from "@/client/ticket-provider";
import type { Dish, ToolInput } from "@/contract/tools";
import { Button } from "../ui/button";
import { Stepper } from "../ui/stepper";

type Edit = ToolInput<"add_to_cart">;

/** Refusals the user can lift by saying so. Diet and allergy refusals are not here on purpose. */
const WAY_FORWARD: Partial<Record<string, { label: string; change: Partial<Edit> }>> = {
  DIFFERENT_RESTAURANT: { label: "Start a new ticket", change: { replace_cart: true } },
  BUDGET_EXCEEDED: { label: "Go over my limit", change: { allow_over_budget: true } },
};

export function useAddDish(dish: Dish) {
  const { cart, editCart } = useTicket();
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<{ error: ApiError; edit: Edit } | null>(null);
  const quantity = cart?.items.find((item) => item.dish_id === dish.dish_id)?.quantity ?? 0;

  async function send(edit: Edit) {
    setPending(true);
    setRefusal(null);
    const error = await editCart(edit);
    setPending(false);
    if (error) setRefusal({ error, edit });
  }

  return {
    quantity,
    pending,
    refusal,
    add: () => send({ dish_id: dish.dish_id, quantity: 1 }),
    setQuantity: (next: number) => send({ dish_id: dish.dish_id, quantity: next, mode: "set" }),
    retry: (change: Partial<Edit>) => refusal && send({ ...refusal.edit, ...change }),
    dismiss: () => setRefusal(null),
  };
}

export type AddDish = ReturnType<typeof useAddDish>;

export function AddControl({ dish, state }: { dish: Dish; state: AddDish }) {
  if (state.quantity > 0) {
    return (
      <Stepper
        itemName={dish.name}
        quantity={state.quantity}
        disabled={state.pending}
        onChange={state.setQuantity}
      />
    );
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      className="min-w-24 text-leaf-800 shadow-lift"
      pending={state.pending}
      onClick={state.add}
      aria-label={`Add ${dish.name}`}
    >
      {!state.pending && <Plus aria-hidden size={16} />}
      Add
    </Button>
  );
}

export function RefusalNote({ state }: { state: AddDish }) {
  if (!state.refusal) return null;
  const { error } = state.refusal;
  const next = WAY_FORWARD[error.code];
  return (
    <div role="alert" className="mt-3 rounded-control bg-caution-soft px-3.5 py-3 text-sm">
      <p className="text-ink leading-snug">{error.message}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {next && (
          <Button size="sm" variant="secondary" onClick={() => state.retry(next.change)}>
            {next.label}
          </Button>
        )}
        <Button size="sm" variant="quiet" onClick={state.dismiss}>
          Leave it
        </Button>
      </div>
    </div>
  );
}
