"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTicket } from "@/client/ticket-provider";
import type { ToolInput } from "@/contract/tools";
import { Button } from "../ui/button";
import { Stepper } from "../ui/stepper";

type Edit = ToolInput<"add_to_cart">;

/** Refusals the user can lift by saying so. Diet and allergy refusals are not here on purpose. */
const WAY_FORWARD: Partial<Record<string, { label: string; change: Partial<Edit> }>> = {
  DIFFERENT_RESTAURANT: { label: "Start a new ticket", change: { replace_cart: true } },
  BUDGET_EXCEEDED: { label: "Go over my limit", change: { allow_over_budget: true } },
};

/** Why the server refused a change, and the one thing that would allow it, if there is one. */
export interface Refusal {
  message: string;
  wayForward: { label: string; go: () => Promise<Refusal | null> } | null;
}

/**
 * Whose list dishes go on: the user's own ticket, or a friend's part of someone else's. A change
 * resolves to the refusal, or to null once it is made.
 */
export interface DishList {
  quantityOf: (dishId: string) => number;
  addOne: (dishId: string) => Promise<Refusal | null>;
  setQuantity: (dishId: string, quantity: number) => Promise<Refusal | null>;
}

/** The same object until the ticket itself changes, so a long list of dishes can skip redrawing. */
export function useTicketList(): DishList {
  const { cart, editCart } = useTicket();
  return useMemo(() => {
    async function send(edit: Edit): Promise<Refusal | null> {
      const error = await editCart(edit);
      if (!error) return null;
      const next = WAY_FORWARD[error.code];
      return {
        message: error.message,
        wayForward: next
          ? { label: next.label, go: () => send({ ...edit, ...next.change }) }
          : null,
      };
    }
    return {
      // A friend may have picked the same dish. Theirs is another line, and only they can change it.
      quantityOf: (dishId) =>
        cart?.items.find((item) => item.dish_id === dishId && !item.for)?.quantity ?? 0,
      addOne: (dishId) => send({ dish_id: dishId, quantity: 1 }),
      setQuantity: (dishId, quantity) => send({ dish_id: dishId, quantity, mode: "set" }),
    };
  }, [cart, editCart]);
}

/** What one dish's control needs. */
export interface AddDish {
  quantity: number;
  pending: boolean;
  refusal: { message: string; wayForward: { label: string; go: () => void } | null } | null;
  add: () => void;
  setQuantity: (quantity: number) => void;
  dismiss: () => void;
}

export function useAddDish(list: DishList, dishId: string): AddDish {
  const [last, setLast] = useState<{
    dishId: string;
    pending: boolean;
    refusal: Refusal | null;
  } | null>(null);
  // A card can switch to another version. What was said about the last one is not about this one.
  const now = last?.dishId === dishId ? last : null;

  async function send(change: () => Promise<Refusal | null>) {
    setLast({ dishId, pending: true, refusal: null });
    const refusal = await change();
    setLast((current) =>
      current?.dishId === dishId ? { dishId, pending: false, refusal } : current,
    );
  }

  const wayForward = now?.refusal?.wayForward;
  return {
    quantity: list.quantityOf(dishId),
    pending: now?.pending ?? false,
    refusal: now?.refusal
      ? {
          message: now.refusal.message,
          wayForward: wayForward
            ? { label: wayForward.label, go: () => send(wayForward.go) }
            : null,
        }
      : null,
    add: () => send(() => list.addOne(dishId)),
    setQuantity: (quantity) => send(() => list.setQuantity(dishId, quantity)),
    dismiss: () => setLast(null),
  };
}

export function AddControl({
  itemName,
  state,
}: {
  /** Read out with each button, e.g. "Masala Dosa (Regular)". */
  itemName: string;
  state: AddDish;
}) {
  if (state.quantity > 0) {
    return (
      <Stepper
        itemName={itemName}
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
      aria-label={`Add ${itemName}`}
    >
      {!state.pending && <Plus aria-hidden size={16} />}
      Add
    </Button>
  );
}

export function RefusalNote({ state }: { state: AddDish }) {
  if (!state.refusal) return null;
  const { message, wayForward } = state.refusal;
  return (
    <div role="alert" className="mt-3 rounded-control bg-caution-soft px-3.5 py-3 text-sm">
      <p className="text-ink leading-snug">{message}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {wayForward && (
          <Button size="sm" variant="secondary" onClick={wayForward.go}>
            {wayForward.label}
          </Button>
        )}
        <Button size="sm" variant="quiet" onClick={state.dismiss}>
          Leave it
        </Button>
      </div>
    </div>
  );
}
