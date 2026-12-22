"use client";

import { ArrowUp, Mic, Square, VolumeX } from "lucide-react";
import { type KeyboardEvent, type Ref, useCallback, useRef, useState } from "react";
import { useDictation } from "@/client/use-dictation";
import { cn } from "../ui/cn";

const SQUARE = "grid size-11 shrink-0 place-items-center rounded-control transition-colors";

export function Composer({
  busy,
  onSend,
  onStop,
  reading,
  onHush,
  inputRef,
}: {
  busy: boolean;
  /** `spoken` is true when any of the message was dictated. */
  onSend: (text: string, spoken: boolean) => void;
  onStop: () => void;
  /** Genie's reply is being read out. */
  reading: boolean;
  onHush: () => void;
  inputRef: Ref<HTMLTextAreaElement>;
}) {
  const [text, setText] = useState("");
  const [spoken, setSpoken] = useState(false);
  /** What was typed before the microphone was switched on. Speech goes after it. */
  const typed = useRef("");
  const ready = text.trim() !== "" && !busy;

  const onSpeech = useCallback((heard: string) => {
    setText([typed.current.trim(), heard].filter(Boolean).join(" ").slice(0, 1000));
    setSpoken(true);
  }, []);
  const dictation = useDictation(onSpeech);

  function send() {
    if (!ready) return;
    dictation.cancel();
    onSend(text.trim(), spoken);
    setText("");
    setSpoken(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    // `isComposing` is true while an Indic or other input method is still building a word.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className="flex items-end gap-1.5 rounded-panel border border-line-strong bg-surface p-1.5 shadow-lift transition-colors focus-within:border-leaf-700"
      >
        <label htmlFor="message" className="sr-only">
          Message Genie
        </label>
        <textarea
          ref={inputRef}
          id="message"
          rows={1}
          maxLength={1000}
          value={text}
          onChange={(event) => {
            dictation.cancel();
            setText(event.target.value);
            if (event.target.value === "") setSpoken(false);
          }}
          onKeyDown={onKeyDown}
          placeholder={dictation.listening ? "Listening" : "Ask in English or Hinglish"}
          className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 leading-normal outline-none placeholder:text-ink-soft"
        />
        {reading ? (
          <button
            type="button"
            onClick={onHush}
            className={cn(SQUARE, "text-leaf-800 hover:bg-leaf-100")}
          >
            <VolumeX aria-hidden size={20} />
            <span className="sr-only">Stop reading aloud</span>
          </button>
        ) : (
          dictation.supported && (
            <button
              type="button"
              aria-pressed={dictation.listening}
              onClick={() => {
                if (dictation.listening) return dictation.stop();
                typed.current = text;
                dictation.start();
              }}
              className={cn(
                SQUARE,
                dictation.listening
                  ? "bg-leaf-200 text-leaf-900"
                  : "text-ink-soft hover:bg-leaf-100 hover:text-leaf-800",
              )}
            >
              <Mic
                aria-hidden
                size={20}
                className={cn(dictation.listening && "motion-safe:animate-pulse")}
              />
              <span className="sr-only">Speak your message</span>
            </button>
          )
        )}
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            className={cn(SQUARE, "border border-line-strong text-ink hover:bg-leaf-50")}
          >
            <Square aria-hidden size={15} fill="currentColor" />
            <span className="sr-only">Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!ready}
            className={cn(
              SQUARE,
              "bg-leaf-800 text-white hover:bg-leaf-900 disabled:bg-line disabled:text-ink-soft",
            )}
          >
            <ArrowUp aria-hidden size={20} />
            <span className="sr-only">Send</span>
          </button>
        )}
      </form>
      <p role="status" className="px-3 text-ink-soft text-sm empty:hidden [&:not(:empty)]:pt-2">
        {dictation.problem}
      </p>
    </>
  );
}
