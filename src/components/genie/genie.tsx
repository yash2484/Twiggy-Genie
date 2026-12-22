"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { SquarePen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTicket } from "@/client/ticket-provider";
import type { ChatRequest, GenieMessage, TicketUpdate } from "@/contract/chat";
import { Button } from "../ui/button";
import { Composer } from "./composer";
import { Message, Thinking } from "./message";

const transport = new DefaultChatTransport<GenieMessage>({
  api: "/api/chat",
  // The server keeps the conversation, so only the new message travels, along with what the user
  // was looking at when they sent it. A "yes" counts only for a question that was on screen.
  prepareSendMessagesRequest: ({ id, messages }) => {
    const message = messages.at(-1);
    const shown = messages.findLast(({ role }) => role === "assistant");
    const body: ChatRequest = {
      conversation_id: id,
      message: { id: message?.id ?? "", text: textOf(message) },
      reply_to: shown?.id ?? null,
    };
    return { body };
  },
});

function textOf(message: GenieMessage | undefined): string {
  return message?.parts.map((part) => (part.type === "text" ? part.text : "")).join("") ?? "";
}

export interface GenieProps {
  conversation: { id: string; messages: GenieMessage[] };
  greeting: string;
  starters: string[];
}

export function Genie({ conversation, greeting, starters }: GenieProps) {
  const [current, setCurrent] = useState(conversation);
  return (
    <Conversation
      key={current.id}
      conversation={current}
      greeting={greeting}
      starters={starters}
      onNew={() => setCurrent({ id: crypto.randomUUID(), messages: [] })}
    />
  );
}

function Conversation({
  conversation,
  greeting,
  starters,
  onNew,
}: GenieProps & { onNew: () => void }) {
  const { applyCart, applyQuote, applyOrder } = useTicket();
  const input = useRef<HTMLTextAreaElement>(null);
  const { messages, sendMessage, status, stop, error, clearError } = useChat<GenieMessage>({
    id: conversation.id,
    messages: conversation.messages,
    transport,
    throttle: 40,
    onData: (part) => {
      if (part.type === "data-ticket") applyUpdate(part.data);
    },
  });
  const busy = status === "submitted" || status === "streaming";
  useFollowNewest(messages, busy);

  function applyUpdate(update: TicketUpdate) {
    if (update.kind === "cart") applyCart(update.cart);
    else if (update.kind === "quote") applyQuote(update.quote);
    else applyOrder(update.order);
  }

  function send(text: string) {
    clearError();
    void sendMessage({ text });
    input.current?.focus();
  }

  const lastAsked = messages.findLast(({ role }) => role === "user");
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem-var(--dock-height,0px))] max-w-3xl flex-col px-4 sm:px-6">
      {messages.length === 0 ? (
        <Welcome greeting={greeting} starters={starters} onChoose={send} />
      ) : (
        <>
          <div className="flex justify-end pt-3">
            <Button variant="quiet" size="sm" onClick={onNew}>
              <SquarePen aria-hidden size={16} />
              New chat
            </Button>
          </div>
          <h1 className="sr-only">Genie</h1>
          <div role="log" aria-label="Conversation" className="flex-1 space-y-7 pt-2 pb-8">
            {messages.map((message, index) => {
              const last = index === messages.length - 1;
              return (
                <Message
                  key={message.id}
                  message={message}
                  live={last && busy}
                  onChoose={last && !busy ? send : null}
                />
              );
            })}
            {status === "submitted" && messages.at(-1)?.role === "user" && <Thinking />}
            {error && (
              <div role="alert" className="rounded-control bg-danger-soft px-4 py-3">
                <p>
                  That reply did not reach you. Your ticket on the server is safe, and nothing was
                  ordered unless Orders shows it.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2.5"
                  onClick={() => send(textOf(lastAsked))}
                >
                  Send it again
                </Button>
              </div>
            )}
          </div>
        </>
      )}
      <div className="sticky bottom-[var(--dock-height,0px)] z-10 bg-ground pb-4 sm:pb-6">
        <Composer busy={busy} onSend={send} onStop={stop} inputRef={input} />
      </div>
    </div>
  );
}

function Welcome({
  greeting,
  starters,
  onChoose,
}: {
  greeting: string;
  starters: string[];
  onChoose: (text: string) => void;
}) {
  return (
    <div className="flex flex-1 flex-col justify-end pt-10 pb-6">
      <h1 className="max-w-[16ch] text-4xl sm:text-5xl">{greeting}</h1>
      <p className="mt-3 max-w-prose text-ink-soft text-lg">
        I find it, check it against your profile and fill the ticket. You always get the last word
        before anything is ordered.
      </p>
      <ul className="mt-7 divide-y divide-line border-line border-y">
        {starters.map((starter) => (
          <li key={starter}>
            <button
              type="button"
              onClick={() => onChoose(starter)}
              className="flex min-h-13 w-full items-center px-1 text-left font-medium text-leaf-800 text-lg transition-colors hover:bg-leaf-100"
            >
              {starter}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Keeps the newest line in view while Genie writes, unless the user has scrolled up to read. */
function useFollowNewest(messages: GenieMessage[], busy: boolean) {
  const following = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      const left = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
      following.current = left < 120;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (busy && messages.at(-1)?.role === "user") following.current = true;
    if (following.current && messages.length > 0) {
      window.scrollTo({ top: document.documentElement.scrollHeight });
    }
  }, [messages, busy]);
}
