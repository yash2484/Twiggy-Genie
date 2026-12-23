"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HostGroup } from "@/contract/group";
import { api } from "./api";
import { CART_KEY, GROUP_KEY } from "./keys";

export type OpenGroup = NonNullable<HostGroup["group"]>;

/** Friends change the ticket from their own phones, so an open group is worth asking about. */
export const GROUP_POLL_MS = 4_000;

/** The group the user is sharing their ticket with, or null. */
export function useOpenGroup(): OpenGroup | null {
  const { data } = useQuery({
    queryKey: GROUP_KEY,
    queryFn: api.group,
    refetchInterval: ({ state }) => (state.data?.group ? GROUP_POLL_MS : false),
  });
  return data?.group ?? null;
}

/** The host's side of a group order. Every action can take dishes off, so the cart is read again. */
export function useGroupActions() {
  const queryClient = useQueryClient();
  const action = useMutation({
    mutationFn: (send: () => Promise<unknown>) => send(),
    onSettled: () =>
      Promise.all(
        [GROUP_KEY, CART_KEY].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
  return {
    pending: action.isPending,
    problem: action.error?.message ?? null,
    open: () => action.mutate(api.openGroup),
    close: () => action.mutate(api.closeGroup),
    remove: (memberId: string) => action.mutate(() => api.removeFriend(memberId)),
  };
}
