"use client";

import { createContext, type ReactNode, type RefObject, useContext, useRef } from "react";
import type { Chat } from "@/components/genie/kept-chat";

const ChatKeeper = createContext<RefObject<Chat | null> | null>(null);

/** Remembers the chat while other pages are open. Signing out leaves this provider, so it forgets. */
export function ChatKeeperProvider({ children }: { children: ReactNode }) {
  const kept = useRef<Chat | null>(null);
  return <ChatKeeper value={kept}>{children}</ChatKeeper>;
}

export function useKeptChat(): RefObject<Chat | null> {
  const kept = useContext(ChatKeeper);
  if (!kept) throw new Error("useKeptChat needs a ChatKeeperProvider");
  return kept;
}
