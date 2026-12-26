import type { GenieMessage } from "@/contract/chat";

export interface Chat {
  id: string;
  messages: GenieMessage[];
  /** When the server last read the chats for this page, in milliseconds. */
  loadedAt: number;
  /** The user stopped the last reply, so nobody is waiting for it. */
  stopped?: boolean;
}

/**
 * The browser's Back button brings a page back as the server first sent it, without what was said on
 * it since. So the chat is also kept in memory, and only a page the server has made since then is newer.
 */
export function chatToShow(loaded: Chat, kept: Chat | null): Chat {
  return kept && kept.loadedAt >= loaded.loadedAt ? kept : loaded;
}

/**
 * The reply a new message answers. Half a reply does not count: the server may have finished it with
 * a question that never got here, and a "yes" would answer that.
 */
export function replyOnScreen(messages: GenieMessage[]): string | null {
  const last = messages.findLast(({ role }) => role === "assistant");
  return last && !last.metadata?.unfinished ? last.id : null;
}

/** What Back may show again. Without the page it was written on, half a reply looks like a whole one. */
export function worthKeeping(messages: GenieMessage[]): GenieMessage[] {
  return messages.at(-1)?.metadata?.unfinished ? messages.slice(0, -1) : messages;
}

/** A chat also opens without its last reply when the page was left before that arrived. */
export function missesReply({ messages, stopped }: Chat): boolean {
  return messages.at(-1)?.role === "user" && !stopped;
}
