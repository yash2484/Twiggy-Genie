"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JoinedGroup, PickInput } from "@/contract/group";
import { ApiError, api } from "./api";
import { GROUP_POLL_MS } from "./use-group";

const isOver = (error: Error | null) =>
  error instanceof ApiError && (error.code === "GROUP_NOT_FOUND" || error.code === "OWN_GROUP");

/** A friend's view of a group: polled while people are picking, then once per delivery step. */
export function useJoinedGroup(code: string) {
  const queryClient = useQueryClient();
  const { data, error, refetch } = useQuery({
    queryKey: ["joined", code],
    queryFn: () => api.joinedGroup(code),
    refetchInterval: ({ state }) => {
      if (isOver(state.error)) return false;
      if (state.data?.state !== "ordered") return GROUP_POLL_MS;
      const seconds = state.data.order?.next_status_in_seconds;
      return seconds == null ? false : seconds * 1000 + 400;
    },
  });

  const apply = useCallback(
    async (next: JoinedGroup) => {
      // A poll that left before this change would bring the old picks back.
      await queryClient.cancelQueries({ queryKey: ["joined", code] });
      queryClient.setQueryData(["joined", code], next);
    },
    [queryClient, code],
  );

  /** Resolves to the error when the server refuses. */
  const pick = useCallback(
    async (input: PickInput): Promise<ApiError | null> => {
      try {
        await apply(await api.pick(code, input));
        return null;
      } catch (reason) {
        // The host may have closed the group, moved it or taken this friend off.
        void queryClient.invalidateQueries({ queryKey: ["joined", code] });
        return reason instanceof ApiError
          ? reason
          : new ApiError(500, "INTERNAL", "Something went wrong. Try again.");
      }
    },
    [queryClient, code, apply],
  );

  return {
    group: isOver(error) ? undefined : data,
    error,
    refetch,
    apply,
    pick,
    leftBehind: useLeftBehind(data),
  };
}

export type PickDish = ReturnType<typeof useJoinedGroup>["pick"];

/**
 * The restaurant this friend had dishes from, after the host moved the group to another one.
 * Those dishes are gone, and an empty list alone would look like a fault.
 */
function useLeftBehind(group: JoinedGroup | undefined): string | null {
  const before = useRef(group);
  const [leftBehind, setLeftBehind] = useState<string | null>(null);
  useEffect(() => {
    const last = before.current;
    before.current = group;
    if (!group || !last?.restaurant) return;
    const moved = last.restaurant.restaurant_id !== group.restaurant?.restaurant_id;
    if (moved && last.mine.length > 0) setLeftBehind(last.restaurant.name);
    if (group.mine.length > 0) setLeftBehind(null);
  }, [group]);
  return leftBehind;
}
