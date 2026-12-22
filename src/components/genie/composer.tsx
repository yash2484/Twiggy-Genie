"use client";

import { ArrowUp, Square } from "lucide-react";
import { type KeyboardEvent, type Ref, useState } from "react";

export function Composer({
  busy,
  onSend,
  onStop,
  inputRef,
}: {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  inputRef: Ref<HTMLTextAreaElement>;
}) {
  const [text, setText] = useState("");
  const ready = text.trim() !== "" && !busy;

  function send() {
    if (!ready) return;
    onSend(text.trim());
    setText("");
  }

  function onKeyDown(event: KeyboardEvent) {
    // `isComposing` is true while an Indic or other input method is still building a word.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex items-end gap-2 rounded-panel border border-line-strong bg-surface p-1.5 shadow-lift transition-colors focus-within:border-leaf-700"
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
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Say what you want, in English or Hinglish"
        className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 leading-normal outline-none placeholder:text-ink-soft"
      />
      {busy ? (
        <button
          type="button"
          onClick={onStop}
          className="grid size-11 shrink-0 place-items-center rounded-control border border-line-strong text-ink hover:bg-leaf-50"
        >
          <Square aria-hidden size={15} fill="currentColor" />
          <span className="sr-only">Stop</span>
        </button>
      ) : (
        <button
          type="submit"
          disabled={!ready}
          className="grid size-11 shrink-0 place-items-center rounded-control bg-leaf-800 text-white transition-colors hover:bg-leaf-900 disabled:bg-line disabled:text-ink-soft"
        >
          <ArrowUp aria-hidden size={20} />
          <span className="sr-only">Send</span>
        </button>
      )}
    </form>
  );
}
