"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
} from "react";
import type { TicketActions, TicketState } from "@/components/ticket/ticket";
import type { Cart, Order, Quote, ToolInput } from "@/contract/tools";
import { ApiError, api } from "./api";
import { CART_KEY, GROUP_KEY } from "./keys";
import { placeOrder } from "./place-order";
import { sameDishes } from "./same-dishes";
import {
  emptyMemory,
  overLimitToOffer,
  problemToShow,
  quoteInFront,
  remember,
} from "./ticket-memory";
import { type CartChanges, useCartChange } from "./use-cart-change";
import { GROUP_POLL_MS, useOpenGroup } from "./use-group";
import { orderKey, useLiveOrder } from "./use-live-order";

type CartEdit = ToolInput<"add_to_cart">;

interface TicketContextValue {
  cart: Cart | undefined;
  state: TicketState;
  /** What the last change of the cart moved, for the ticket and the phone strip to show. */
  changes: CartChanges;
  busy: boolean;
  problem: string | null;
  /** Repeats the refused quantity with the user's leave to pass their limit. Null when that is not why. */
  goOverLimit: (() => void) | null;
  /** A yes may have become an order, and nobody can tell yet. */
  unsure: boolean;
  actions: TicketActions;
  /** Resolves to the error when the server refuses, so the caller can offer a next step. */
  editCart: (edit: CartEdit) => Promise<ApiError | null>;
  /** Genie changes the same ticket through `/mcp`. Its results arrive here. */
  applyCart: (cart: Cart) => void;
  applyQuote: (quote: Quote) => void;
  applyOrder: (order: Order) => void;
  /** Nobody can tell whether the quote became an order. Its button stays, because asking again is safe. */
  doubtQuote: () => void;
  /** Puts an order in front because the user asked to see it, which on a phone opens the sheet. */
  showOrder: (order: Order) => void;
  /** Goes up each time the user asks to see the ticket. */
  reveals: number;
  /** Every order this page has heard of since it loaded, as it was then. */
  heardOrders: Order[];
  /** The order the ticket follows. Whoever follows others leaves this one to it. */
  followedId: string | null;
  /** The chat announces the steps of every order, so the ticket beside it need not. */
  chatReports: boolean;
  setChatReports: (reports: boolean) => void;
}

const TicketContext = createContext<TicketContextValue | null>(null);

export function useTicket(): TicketContextValue {
  const value = useContext(TicketContext);
  if (!value) throw new Error("useTicket needs a TicketProvider");
  return value;
}

/**
 * Owns what the ticket shows. The server owns whether any of it is allowed: every action here is a
 * request, and the ticket moves on only when the server's answer says so.
 */
export function TicketProvider({
  activeOrder,
  children,
}: {
  activeOrder: Order | null;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [memory, tell] = useReducer(remember, activeOrder?.order_id ?? null, emptyMemory);
  const { quote, doubt, checkedAt } = memory;
  const [reveals, setReveals] = useState(0);
  const [heardOrders, setHeardOrders] = useState<Order[]>([]);
  const [chatReports, setChatReports] = useState(false);
  /** An order was just placed from this cart, and we have not read what is left of it. */
  const [cartInDoubt, setCartInDoubt] = useState(false);

  const group = useOpenGroup();
  const { data: cart, dataUpdatedAt: cartReadAt } = useQuery({
    queryKey: CART_KEY,
    queryFn: api.cart,
    // After a lost answer the next reading settles what happened, once the connection is back.
    refetchInterval: group || doubt?.quote ? GROUP_POLL_MS : false,
  });
  const order = useLiveOrder(memory.orderId, activeOrder);
  // Kept here, outside the states of the ticket and both of its copies.
  const changes = useCartChange(cart);

  const applyCart = useCallback(
    async (next: Cart) => {
      // A poll that left before this edit would bring the old cart back.
      await queryClient.cancelQueries({ queryKey: CART_KEY });
      queryClient.setQueryData(CART_KEY, next);
      tell({ type: "cart_edited", cartIsEmpty: next.items.length === 0 });
    },
    [queryClient],
  );

  const applyQuote = useCallback(
    async (next: Quote) => {
      await queryClient.cancelQueries({ queryKey: CART_KEY });
      tell({ type: "quoted", quote: next, at: Date.now() });
    },
    [queryClient],
  );

  const applyOrder = useCallback(
    (next: Order) => {
      queryClient.setQueryData(orderKey(next.order_id), next);
      tell({ type: "ordered", order: next });
      setHeardOrders((all) => [next, ...all.filter((one) => one.order_id !== next.order_id)]);
      setCartInDoubt(true);
      void queryClient
        .invalidateQueries({ queryKey: CART_KEY })
        .finally(() => setCartInDoubt(false));
      void queryClient.invalidateQueries({ queryKey: GROUP_KEY });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    [queryClient],
  );

  const showOrder = useCallback(
    (next: Order) => {
      applyOrder(next);
      setReveals((count) => count + 1);
    },
    [applyOrder],
  );

  const unsure = doubt !== null;
  const loseAnswer = useCallback(
    (asked?: Quote) => {
      tell({ type: "lost_answer", quote: asked });
      // Every reading can lead to another try, so a try must not lead straight to another reading.
      if (!unsure) void queryClient.invalidateQueries({ queryKey: CART_KEY });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    [queryClient, unsure],
  );
  const doubtQuote = useCallback(() => loseAnswer(), [loseAnswer]);

  // A lapsed quote would only be refused, so take the button away when its time is up.
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(
      () => tell({ type: "lapsed" }),
      Math.max(0, new Date(quote.expires_at).getTime() - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [quote]);

  const edit = useMutation({ mutationFn: api.editCart, onSuccess: applyCart });
  const review = useMutation({
    mutationFn: api.preview,
    onSuccess: applyQuote,
    onError: (error) => {
      tell({ type: "failed", message: error.message });
      void queryClient.invalidateQueries({ queryKey: CART_KEY });
    },
  });
  const place = useMutation({
    mutationFn: (asked: Quote) => placeOrder(asked.confirmation_id),
    onSuccess: (result, asked) => {
      switch (result.kind) {
        case "placed":
          return applyOrder(result.order);
        case "second_yes":
          return applyQuote(result.quote);
        case "refused":
          tell({
            type: "refused",
            confirmationId: asked.confirmation_id,
            message: result.message,
          });
          void queryClient.invalidateQueries({ queryKey: CART_KEY });
          return;
        case "unknown":
          return loseAnswer(asked);
      }
    },
    // An answer we could not read is as good as lost.
    onError: (_error, asked) => loseAnswer(asked),
  });

  // A cart that changed outside this page voids the quote like any edit: a friend picked something.
  // After a lost answer it may also be empty because the order went through. Then the same yes is
  // sent again. It finds that order, and cannot place another one from a cart that has changed.
  const { mutate: sendYes, isPending: placing } = place;
  const inFront = quoteInFront(memory);
  useEffect(() => {
    if (placing || !inFront || !cart || cartReadAt <= checkedAt) return;
    if (sameDishes(inFront.items, cart.items)) return;
    if (unsure) {
      tell({ type: "asked_again", cartReadAt });
      sendYes(inFront);
      return;
    }
    tell({ type: "cart_moved", cartIsEmpty: cart.items.length === 0 });
  }, [placing, unsure, inFront, checkedAt, cart, cartReadAt, sendYes]);

  const cancel = useMutation({
    mutationFn: api.cancelOrder,
    onSuccess: applyOrder,
    onError: (error, cancelledId) => {
      tell({ type: "failed", message: error.message });
      void queryClient.invalidateQueries({ queryKey: orderKey(cancelledId) });
    },
  });

  const editCart = useCallback(
    async (change: CartEdit): Promise<ApiError | null> => {
      tell({ type: "trying" });
      try {
        await edit.mutateAsync(change);
        return null;
      } catch (error) {
        return error instanceof ApiError
          ? error
          : new ApiError(500, "INTERNAL", "Something went wrong. Try again.");
      }
    },
    [edit.mutateAsync],
  );

  const setQuantity = useCallback(
    async (dishId: string, quantity: number, allowed: boolean) => {
      const refusal = await editCart({
        dish_id: dishId,
        quantity,
        mode: "set",
        ...(allowed && { allow_over_budget: true }),
      });
      if (!refusal) return;
      const overLimit = refusal.code === "BUDGET_EXCEEDED" ? { dishId, quantity } : undefined;
      tell({ type: "failed", message: refusal.message, overLimit });
    },
    [editCart],
  );
  const overLimit = overLimitToOffer(memory);

  const actions = useMemo<TicketActions>(
    () => ({
      onQuantity: (dishId, quantity) => setQuantity(dishId, quantity, false),
      onReview: () => {
        tell({ type: "trying" });
        review.mutate();
      },
      onPlace: () => {
        if (!inFront) return;
        tell({ type: "trying" });
        sendYes(inFront);
      },
      onEdit: () => tell({ type: "edit_opened" }),
      onCancelOrder: (id) => cancel.mutate(id),
      onNewOrder: () => tell({ type: "order_put_away" }),
      onBackToCart: () => tell({ type: "cart_opened" }),
    }),
    [setQuantity, review.mutate, sendYes, inFront, cancel.mutate],
  );

  const cartHasItems = cart !== undefined && cart.items.length > 0;
  const orderShows = memory.orderInFront || (!cartHasItems && !inFront);
  // A yes in doubt with an empty cart has nothing to edit, and "nothing on it" could be a lie.
  const quoteShows = inFront && (!memory.editing || (unsure && !cartHasItems));
  const state: TicketState =
    order && orderShows
      ? { kind: "placed", order, cartWaiting: cartHasItems && !cartInDoubt }
      : quoteShows
        ? inFront.stage === 2
          ? { kind: "second_copy", quote: inFront, limit: cart?.budget.limit ?? null }
          : { kind: "quoted", quote: inFront }
        : cartHasItems
          ? { kind: "draft", cart, voided: memory.voided }
          : { kind: "empty" };

  const busy = edit.isPending || review.isPending || place.isPending || cancel.isPending;

  return (
    <TicketContext
      value={{
        cart,
        state,
        changes,
        reveals,
        busy,
        problem: problemToShow(memory),
        goOverLimit: overLimit && (() => setQuantity(overLimit.dishId, overLimit.quantity, true)),
        unsure,
        actions,
        editCart,
        applyCart,
        applyQuote,
        applyOrder,
        doubtQuote,
        showOrder,
        heardOrders,
        followedId: memory.orderId,
        chatReports,
        setChatReports,
      }}
    >
      {children}
    </TicketContext>
  );
}
