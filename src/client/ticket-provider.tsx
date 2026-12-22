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
import { placeOrder } from "./place-order";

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
}

const TicketContext = createContext<TicketContextValue | null>(null);

export function useTicket(): TicketContextValue {
  const value = useContext(TicketContext);
  if (!value) throw new Error("useTicket needs a TicketProvider");
  return value;
}

const CART_KEY = ["cart"];
const orderKey = (orderId: string) => ["order", orderId];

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
  /** The user went back to the cart. The quote still counts until they change something. */
  const [editing, setEditing] = useState(false);
  const [voided, setVoided] = useState<{ total: number } | null>(null);
  const [orderId, setOrderId] = useState(activeOrder?.order_id ?? null);
  const [problem, setProblem] = useState<string | null>(null);

  const { data: cart } = useQuery({ queryKey: CART_KEY, queryFn: api.cart });
  const { data: order } = useQuery({
    queryKey: orderKey(orderId ?? "none"),
    queryFn: () => api.order(orderId ?? ""),
    enabled: orderId !== null,
    initialData: activeOrder?.order_id === orderId ? (activeOrder ?? undefined) : undefined,
    // Ask again just after the next step is due, not on a fixed beat.
    refetchInterval: ({ state }) => {
      const seconds = state.data?.next_status_in_seconds;
      return seconds == null ? false : seconds * 1000 + 400;
    },
  });

  const applyCart = useCallback(
    (next: Cart) => {
      queryClient.setQueryData(CART_KEY, next);
      setProblem(null);
      setVoided(quote && next.items.length > 0 ? { total: quote.total } : null);
      setQuote(null);
      setEditing(false);
    },
    [queryClient, quote],
  );

  const applyQuote = useCallback((next: Quote) => {
    setQuote(next);
    setEditing(false);
    setVoided(null);
    setProblem(null);
  }, []);

  const applyOrder = useCallback(
    (next: Order) => {
      queryClient.setQueryData(orderKey(next.order_id), next);
      setOrderId(next.order_id);
      setQuote(null);
      setVoided(null);
      setProblem(null);
      void queryClient.invalidateQueries({ queryKey: CART_KEY });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    [queryClient],
  );

  // A lapsed quote would only be refused, so take the button away when its time is up.
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(
      () => {
        setQuote(null);
        setProblem("That quote lapsed after ten minutes. Review the order again for a fresh one.");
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
          setProblem(
            "We lost the connection and cannot tell whether that went through. Check Orders before trying again.",
          );
      }
    },
    onError: (error) => setProblem(error.message),
  });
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
      setProblem(null);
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
        setProblem(null);
      },
      onCancelOrder: (id) => cancel.mutate(id),
      onNewOrder: () => setOrderId(null),
    }),
    [editCart, review.mutate, place.mutate, cancel.mutate],
  );

  const state: TicketState =
    quote && !editing
      ? quote.stage === 2
        ? { kind: "second_copy", quote, limit: cart?.budget.limit ?? null }
        : { kind: "quoted", quote }
      : cart && cart.items.length > 0
        ? { kind: "draft", cart, voided }
        : order
          ? { kind: "placed", order }
          : { kind: "empty" };

  const busy = edit.isPending || review.isPending || place.isPending || cancel.isPending;

  return (
    <TicketContext
      value={{ cart, state, busy, problem, actions, editCart, applyCart, applyQuote, applyOrder }}
    >
      {children}
    </TicketContext>
  );
}
