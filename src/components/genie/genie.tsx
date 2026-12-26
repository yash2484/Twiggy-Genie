"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { SquarePen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useKeptChat } from "@/client/chat-keeper";
import { useTicket } from "@/client/ticket-provider";
import { useReadAloud } from "@/client/use-read-aloud";
import type { ChatRequest, GenieMessage, TicketUpdate } from "@/contract/chat";
import type { Order } from "@/contract/tools";
import { hasPhoto } from "../food/dish-photo";
import { useCoveredHeight } from "../shell/dock";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Composer } from "./composer";
import { type Chat, chatToShow, missesReply, replyOnScreen, worthKeeping } from "./kept-chat";
import { Message, Thinking } from "./message";
import { FollowOrder, OrderStep } from "./order-step";
import { useOrderLines } from "./use-order-lines";
import { type Example, Starters, WorkedExample } from "./worked-example";

const transport = new DefaultChatTransport<GenieMessage>({
  api: "/api/chat",
  // The server keeps the conversation, so only the new message travels, along with what the user
  // was looking at when they sent it. A "yes" counts only for a question that was on screen.
  prepareSendMessagesRequest: ({ id, messages }) => {
    const message = messages.at(-1);
    const body: ChatRequest = {
      conversation_id: id,
      message: { id: message?.id ?? "", text: textOf(message) },
      reply_to: replyOnScreen(messages),
    };
    return { body };
  },
});

function textOf(message: GenieMessage | undefined): string {
  return message?.parts.map((part) => (part.type === "text" ? part.text : "")).join("") ?? "";
}

const showsPhotos = ({ parts }: GenieMessage) =>
  parts.some(
    (part) => part.type === "data-dishes" && part.data.dishes.some((d) => hasPhoto(d.name)),
  );

/** A pause between parts, and "2 Masala Dosa" where the page shows "2 × Masala Dosa". */
function readable(message: GenieMessage): string {
  return message.parts
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n")
    .replaceAll(" × ", " ");
}

export interface GenieProps {
  chat: Chat;
  /** Orders with a step in this chat, and any still on its way. */
  orders: Order[];
  greeting: string;
  starters: string[];
  example: Example;
}

export function Genie({ chat, ...opening }: GenieProps) {
  const kept = useKeptChat();
  const [current, setCurrent] = useState(() => chatToShow(chat, kept.current));
  const { loadedAt } = chat;
  return (
    <Conversation
      key={current.id}
      chat={current}
      {...opening}
      onNew={() => setCurrent({ id: crypto.randomUUID(), messages: [], loadedAt })}
      onChange={(messages, stopped) => {
        kept.current = { id: current.id, messages, loadedAt, stopped };
      }}
    />
  );
}

function Conversation({
  chat,
  orders,
  greeting,
  starters,
  example,
  onNew,
  onChange,
}: GenieProps & {
  onNew: () => void;
  onChange: (messages: GenieMessage[], stopped: boolean) => void;
}) {
  const router = useRouter();
  const { applyCart, applyQuote, applyOrder, doubtQuote } = useTicket();
  const input = useRef<HTMLTextAreaElement>(null);
  const composer = useCoveredHeight("--composer-height");
  /** Someone who spoke gets the answer read out. Someone who typed does not. */
  const answerAloud = useRef(false);
  const { reading, read, hush } = useReadAloud();
  const [lost, setLost] = useState(() => missesReply(chat));
  const [stopped, setStopped] = useState(chat.stopped ?? false);
  const { messages, sendMessage, status, stop, error, clearError } = useChat<GenieMessage>({
    id: chat.id,
    messages: chat.messages,
    transport,
    throttle: 40,
    onData: (part) => {
      if (part.type === "data-ticket") applyUpdate(part.data);
      // The header and the profile page both show the allergies, and Genie has just added one.
      if (part.type === "data-step" && part.data.tool === "add_allergy") {
        if (part.data.status === "done") router.refresh();
      }
    },
    onFinish: ({ message, isAbort }) => {
      // A connection can also end early without an error.
      const whole = message.metadata?.unfinished === false;
      setLost(!whole && !isAbort);
      if (answerAloud.current && whole) read(readable(message));
    },
  });
  const busy = status === "submitted" || status === "streaming";
  useEffect(() => onChange(worthKeeping(messages), stopped));
  const { lines, toFollow } = useOrderLines(messages, busy, orders);
  useFollowNewest(messages, busy, lines.length);

  function applyUpdate(update: TicketUpdate) {
    if (update.kind === "cart") applyCart(update.cart);
    else if (update.kind === "quote") applyQuote(update.quote);
    else if (update.kind === "order") applyOrder(update.order);
    else doubtQuote();
  }

  function send(text: string, spoken = false) {
    clearError();
    setLost(false);
    setStopped(false);
    hush();
    answerAloud.current = spoken;
    void sendMessage({ text });
    input.current?.focus();
  }

  const lastAsked = messages.findLast(({ role }) => role === "user");
  const empty = messages.length === 0;
  // Under every group it would be noise, so it stays with the newest photos.
  const photoNoteAt = messages.findLastIndex(showsPhotos);
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem-var(--dock-height,0px))] max-w-3xl flex-col px-4 sm:px-6">
      {empty ? (
        <div className="pt-8 pb-6 lg:pt-12">
          <h1 className="max-w-[16ch] text-4xl sm:text-5xl">{greeting}</h1>
          <p className="mt-3 max-w-prose text-ink-soft text-lg">
            I find it, check it against your profile and fill the ticket. You always get the last
            word before anything is ordered.
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="flex justify-end pt-3">
            <Button variant="quiet" size="sm" onClick={onNew}>
              <SquarePen aria-hidden size={16} />
              New chat
            </Button>
          </div>
          <h1 className="sr-only">Genie</h1>
          {/* The message box covers the bottom of the page here, on top of the bars. */}
          <div
            role="log"
            aria-label="Conversation"
            className="flex-1 space-y-7 pt-2 pb-8 [--covered:calc(var(--dock-height,0px)+var(--composer-height,0px))]"
          >
            {/* One flat list. A step moved to another parent would land, and be read out, again. */}
            {messages.flatMap((message, index) => {
              const last = index === messages.length - 1;
              return [
                <Message
                  key={message.id}
                  message={message}
                  live={last && busy}
                  photoNote={index === photoNoteAt}
                  onChoose={last && !busy ? (choice) => send(choice) : null}
                />,
                last && status === "submitted" && message.role === "user" && (
                  <Thinking key="thinking" />
                ),
                ...lines
                  .filter(({ after }) => after === message.id)
                  .map((line) => <OrderStep key={line.key} line={line} />),
              ];
            })}
            {(error || lost) && <LostReply onRetry={() => send(textOf(lastAsked))} />}
          </div>
          {/* Only here: an empty chat reports nothing, so it needs no streams. */}
          {toFollow.map((order) => (
            <FollowOrder key={order.order_id} order={order} />
          ))}
        </div>
      )}
      {/* The same box in both states, so what is typed and the focus survive the first message. */}
      <div
        ref={composer}
        className={cn(
          !empty && "sticky bottom-[var(--dock-height,0px)] z-10 bg-ground pb-4 sm:pb-6",
        )}
      >
        <Composer
          busy={busy}
          onSend={send}
          onStop={() => {
            setStopped(true);
            void stop();
          }}
          reading={reading}
          onHush={hush}
          inputRef={input}
        />
      </div>
      {empty && (
        <>
          <Starters starters={starters} example={example} onChoose={send} />
          <WorkedExample example={example} onTry={send} />
        </>
      )}
    </div>
  );
}

function LostReply({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-control bg-danger-soft px-4 py-3">
      <p>
        That reply did not reach you. Your ticket on the server is safe, and nothing was ordered
        unless Orders shows it.
      </p>
      <Button variant="secondary" size="sm" className="mt-2.5" onClick={onRetry}>
        Send it again
      </Button>
    </div>
  );
}

/** Keeps the newest line in view while Genie writes, unless the user has scrolled up to read. */
function useFollowNewest(messages: GenieMessage[], busy: boolean, orderLines: number) {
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
  // On its own, because a step must never pull someone down who has scrolled up while Genie thinks.
  useEffect(() => {
    if (following.current && orderLines > 0) {
      window.scrollTo({ top: document.documentElement.scrollHeight });
    }
  }, [orderLines]);
}
