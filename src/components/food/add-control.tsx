"use client";

import { Plus } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { fingerprint } from "@/client/same-dishes";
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
  /** The reader's own dishes on it, as text. Null until it has loaded. */
  contents: string | null;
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
      contents: cart ? fingerprint(cart.items.filter((item) => !item.for)) : null,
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
  /** Goes up when this dish is done with and should have the focus back. */
  returns: number;
  refusal: {
    message: string;
    wayForward: { label: string; go: () => void } | null;
    takesFocus: boolean;
  } | null;
  add: () => void;
  setQuantity: (quantity: number) => void;
  dismiss: () => void;
}

/** The dish whose buttons were pressed last. A slower answer about another one leaves the focus be. */
let pressedLast: string | null = null;

export function useAddDish(list: DishList, dishId: string): AddDish {
  const id = useId();
  const [returns, setReturns] = useState(0);
  const [last, setLast] = useState<{
    dishId: string;
    pending: boolean;
    refusal: (Refusal & { takesFocus: boolean }) | null;
  } | null>(null);
  // A card can switch to another version. What was said about the last one is not about this one.
  const now = last?.dishId === dishId ? last : null;

  // A refusal is about the ticket as it was. Once that changes it goes for good, because changing
  // the ticket back is no reason to say it again. The first reading of the ticket is not a change.
  const contents = useRef(list.contents);
  useEffect(() => {
    const before = contents.current;
    contents.current = list.contents;
    if (before === null || before === list.contents) return;
    setLast((current) => (current?.pending ? current : null));
  }, [list.contents]);

  async function send(change: () => Promise<Refusal | null>) {
    pressedLast = id;
    setLast({ dishId, pending: true, refusal: null });
    const refused = await change();
    const takesFocus = pressedLast === id;
    const refusal = refused && { ...refused, takesFocus };
    setLast((current) =>
      current?.dishId === dishId ? { dishId, pending: false, refusal } : current,
    );
    if (!refused && takesFocus) setReturns((count) => count + 1);
  }

  const refusal = now?.refusal ?? null;
  const wayForward = refusal?.wayForward;
  return {
    quantity: list.quantityOf(dishId),
    pending: now?.pending ?? false,
    returns,
    refusal: refusal && {
      message: refusal.message,
      takesFocus: refusal.takesFocus,
      wayForward: wayForward ? { label: wayForward.label, go: () => send(wayForward.go) } : null,
    },
    add: () => send(() => list.addOne(dishId)),
    setQuantity: (quantity) => send(() => list.setQuantity(dishId, quantity)),
    dismiss: () => {
      pressedLast = id;
      setLast(null);
      setReturns((count) => count + 1);
    },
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
  const controls = useRef<HTMLDivElement>(null);
  const lastUsed = useRef<EventTarget | null>(null);
  // Buttons are off while a change is sent, and Add gives way to the stepper. Both drop the focus,
  // which would send a keyboard user back to the top of the page after every dish.
  useEffect(() => {
    if (state.returns === 0 || document.activeElement !== document.body) return;
    const usable = [
      ...(controls.current?.querySelectorAll<HTMLButtonElement>("button:enabled") ?? []),
    ];
    const next = usable.find((button) => button === lastUsed.current) ?? usable.at(-1);
    next?.focus({ preventScroll: true });
  }, [state.returns]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only notes which button had the focus
    <div
      ref={controls}
      className="contents"
      onFocus={(event) => {
        lastUsed.current = event.target;
      }}
    >
      {state.quantity > 0 ? (
        <Stepper
          itemName={itemName}
          quantity={state.quantity}
          disabled={state.pending}
          onChange={state.setQuantity}
        />
      ) : (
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
      )}
    </div>
  );
}

export function RefusalNote({ state }: { state: AddDish }) {
  if (!state.refusal) return null;
  return <Refused {...state.refusal} onLeave={state.dismiss} />;
}

function Refused({
  message,
  wayForward,
  takesFocus,
  onLeave,
}: NonNullable<AddDish["refusal"]> & { onLeave: () => void }) {
  const note = useRef<HTMLDivElement>(null);
  // Under a row of cards this can start below the screen or behind the bars at the bottom, and then
  // Add looks as if it did nothing.
  useEffect(() => {
    const box = note.current;
    if (!box) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const covered = Number.parseFloat(getComputedStyle(box).scrollMarginBottom);
    // Older Chromes take "nearest" as done when the bars cover it, so ask for the end by name.
    const low = box.getBoundingClientRect().bottom + covered > window.innerHeight;
    box.scrollIntoView({ block: low ? "end" : "nearest", behavior: still ? "auto" : "smooth" });
    if (takesFocus && document.activeElement === document.body) box.focus({ preventScroll: true });
  }, [takesFocus]);
  return (
    <div
      ref={note}
      role="alert"
      tabIndex={-1}
      className="mt-3 scroll-mb-[calc(var(--covered,var(--dock-height,0px))+0.75rem)] rounded-control bg-caution-soft px-3.5 py-3 text-sm"
    >
      <p className="text-ink leading-snug">{message}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {wayForward && (
          <Button size="sm" variant="secondary" onClick={wayForward.go}>
            {wayForward.label}
          </Button>
        )}
        <Button size="sm" variant="quiet" onClick={onLeave}>
          Leave it
        </Button>
      </div>
    </div>
  );
}
