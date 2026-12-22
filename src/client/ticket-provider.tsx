"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { TicketActions, TicketState } from "@/components/ticket/ticket";
import type { Cart, Order, Quote, ToolInput } from "@/contract/tools";
import { ApiError, api } from "./api";
import { CART_KEY, GROUP_KEY } from "./keys";
import { placeOrder } from "./place-order";
import { sameDishes } from "./same-dishes";
import { GROUP_POLL_MS, useOpenGroup } from "./use-group";
import { orderKey, useLiveOrder } from "./use-live-order";

type CartEdit = ToolInput<"add_to_cart">;

interface TicketContextValue {
  cart: Cart | undefined;
  state: TicketState;
  busy: boolean;
  problem: string | null;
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
}

/** Stays until an order or a new quote settles it. Editing the cart does not. */
const UNSURE =
  "We lost the connection and cannot tell whether that went through. Check Orders before trying again.";
const unlessUnsure = (problem: string | null) => (problem === UNSURE ? problem : null);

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
  const [quote, setQuote] = useState<Quote | null>(null);
  /** Carts read before this say nothing new about the quote. */
  const [checkedAt, setCheckedAt] = useState(0);
  /** The user went back to the cart. The quote still counts until they change something. */
  const [editing, setEditing] = useState(false);
  const [voided, setVoided] = useState<{ total: number } | null>(null);
  const [orderId, setOrderId] = useState(activeOrder?.order_id ?? null);
  /** Set by anything that happens to an order, and cleared by anything that happens to the cart. */
  const [orderInFront, setOrderInFront] = useState(false);
  const [reveals, setReveals] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const unsure = problem === UNSURE;
  /** An order was just placed from this cart, and we have not read what is left of it. */
  const [cartInDoubt, setCartInDoubt] = useState(false);

  const group = useOpenGroup();
  const { data: cart, dataUpdatedAt: cartReadAt } = useQuery({
    queryKey: CART_KEY,
    queryFn: api.cart,
    // After a lost answer the next reading settles what happened, once the connection is back.
    refetchInterval: group || (unsure && quote) ? GROUP_POLL_MS : false,
  });
  const order = useLiveOrder(orderId, activeOrder);

  const applyCart = useCallback(
    async (next: Cart) => {
      // A poll that left before this edit would bring the old cart back.
      await queryClient.cancelQueries({ queryKey: CART_KEY });
      queryClient.setQueryData(CART_KEY, next);
      setProblem(unlessUnsure);
      setVoided(quote && next.items.length > 0 ? { total: quote.total } : null);
      setQuote(null);
      setEditing(false);
      setOrderInFront(false);
    },
    [queryClient, quote],
  );

  const applyQuote = useCallback(
    async (next: Quote) => {
      await queryClient.cancelQueries({ queryKey: CART_KEY });
      setQuote(next);
      setCheckedAt(Date.now());
      setEditing(false);
      setOrderInFront(false);
      setVoided(null);
      setProblem(null);
    },
    [queryClient],
  );

  const applyOrder = useCallback(
    (next: Order) => {
      queryClient.setQueryData(orderKey(next.order_id), next);
      setOrderId(next.order_id);
      setOrderInFront(true);
      setQuote(null);
      setVoided(null);
      setProblem(null);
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

  const doubtQuote = useCallback(() => {
    setProblem(UNSURE);
    // Every reading can lead to another try, so a try must not lead straight to another reading.
    if (!unsure) void queryClient.invalidateQueries({ queryKey: CART_KEY });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
  }, [queryClient, unsure]);

  // A lapsed quote would only be refused, so take the button away when its time is up.
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(
      () => {
        setQuote(null);
        setProblem(
          (last) =>
            unlessUnsure(last) ??
            "That quote lapsed after ten minutes. Review the order again for a fresh one.",
        );
      },
      Math.max(0, new Date(quote.expires_at).getTime() - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [quote]);

  const edit = useMutation({ mutationFn: api.editCart, onSuccess: applyCart });
  const review = useMutation({
    mutationFn: api.preview,
    onSuccess: applyQuote,
    onError: (error) => {
      setProblem(error.message);
      void queryClient.invalidateQueries({ queryKey: CART_KEY });
    },
  });
  const place = useMutation({
    mutationFn: (confirmationId: string) => placeOrder(confirmationId),
    onSuccess: (result) => {
      switch (result.kind) {
        case "placed":
          return applyOrder(result.order);
        case "second_yes":
          return applyQuote(result.quote);
        case "refused":
          setQuote(null);
          setProblem(result.message);
          void queryClient.invalidateQueries({ queryKey: CART_KEY });
          return;
        case "unknown":
          return doubtQuote();
      }
    },
    onError: (error) => setProblem(error.message),
  });

  // A cart that changed outside this page voids the quote like any edit: a friend picked something.
  // After a lost answer it may also be empty because the order went through. Then the same yes is
  // sent again. It finds that order, and cannot place another one from a cart that has changed.
  const { mutate: sendYes, isPending: placing } = place;
  useEffect(() => {
    if (placing || !quote || !cart || cartReadAt <= checkedAt) return;
    if (sameDishes(quote.items, cart.items)) return;
    if (unsure) {
      setCheckedAt(cartReadAt);
      sendYes(quote.confirmation_id);
      return;
    }
    setVoided(cart.items.length > 0 ? { total: quote.total } : null);
    setQuote(null);
    setEditing(false);
  }, [placing, unsure, quote, checkedAt, cart, cartReadAt, sendYes]);

  const cancel = useMutation({
    mutationFn: api.cancelOrder,
    onSuccess: applyOrder,
    onError: (error, cancelledId) => {
      setProblem(error.message);
      void queryClient.invalidateQueries({ queryKey: orderKey(cancelledId) });
    },
  });

  const editCart = useCallback(
    async (change: CartEdit): Promise<ApiError | null> => {
      setProblem(unlessUnsure);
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

  const actions = useMemo<TicketActions>(
    () => ({
      onQuantity: async (dishId, quantity) => {
        const refusal = await editCart({ dish_id: dishId, quantity, mode: "set" });
        if (refusal) setProblem(refusal.message);
      },
      onReview: () => {
        setProblem(null);
        review.mutate();
      },
      onPlace: (confirmationId) => {
        setProblem(null);
        place.mutate(confirmationId);
      },
      onEdit: () => {
        setEditing(true);
        setProblem(unlessUnsure);
      },
      onCancelOrder: (id) => cancel.mutate(id),
      onNewOrder: () => setOrderId(null),
      onBackToCart: () => setOrderInFront(false),
    }),
    [editCart, review.mutate, place.mutate, cancel.mutate],
  );

  const cartHasItems = cart !== undefined && cart.items.length > 0;
  const state: TicketState =
    order && (orderInFront || !cartHasItems) && !quote
      ? { kind: "placed", order, cartWaiting: cartHasItems && !cartInDoubt }
      : quote && !editing
        ? quote.stage === 2
          ? { kind: "second_copy", quote, limit: cart?.budget.limit ?? null }
          : { kind: "quoted", quote }
        : cartHasItems
          ? { kind: "draft", cart, voided }
          : { kind: "empty" };

  const busy = edit.isPending || review.isPending || place.isPending || cancel.isPending;

  return (
    <TicketContext
      value={{
        cart,
        state,
        reveals,
        busy,
        problem,
        actions,
        editCart,
        applyCart,
        applyQuote,
        applyOrder,
        doubtQuote,
        showOrder,
      }}
    >
      {children}
    </TicketContext>
  );
}
