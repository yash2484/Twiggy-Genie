import type { GenieMessage } from "@/contract/chat";

export interface Chat {
  id: string;
  messages: GenieMessage[];
  /** When the server last read the chats for this page, in milliseconds. */
  loadedAt: number;
}

/**
 * The browser's Back button brings a page back as the server first sent it, without what was said on
 * it since. So the chat is also kept in memory, and only a page the server has made since then is newer.
 */
export function chatToShow(loaded: Chat, kept: Chat | null): Chat {
  return kept && kept.loadedAt >= loaded.loadedAt ? kept : loaded;
}

/**
 * What may be shown again later. Not half a reply: the server finishes it without this page, and it
 * may end on a question that nobody here has read, while a "yes" would still answer it.
 */
export function worthKeeping(messages: GenieMessage[], writing: boolean): GenieMessage[] {
  return writing && messages.at(-1)?.role === "assistant" ? messages.slice(0, -1) : messages;
}
