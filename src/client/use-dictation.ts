"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The part of the Web Speech API used here. TypeScript's DOM types do not include it. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  const scope = window as { SpeechRecognition?: RecognitionClass } & {
    webkitSpeechRecognition?: RecognitionClass;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

/** Hindi speakers get Devanagari back, which Genie reads. Everyone else gets Indian English. */
function spokenLanguage(): string {
  return navigator.languages.some((language) => language.startsWith("hi")) ? "hi-IN" : "en-IN";
}

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The browser is blocking the microphone. Allow it for this site, or type instead.",
  "service-not-allowed": "This browser does not allow voice typing here. Type instead.",
  "audio-capture": "No microphone found. Type instead.",
  network: "Voice typing needs a connection and could not reach it. Type instead.",
};

const noChanges = () => () => {};

/**
 * Speech to text in the browser. It only ever fills the message box: sending stays a separate act,
 * so a misheard "yes" cannot order anything.
 */
export function useDictation(onText: (text: string) => void) {
  const supported = useSyncExternalStore(
    noChanges,
    () => recognitionClass() !== undefined,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<Recognition | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  const start = useCallback(() => {
    const Recognizer = recognitionClass();
    if (!Recognizer || active.current) return;
    const recognition = new Recognizer();
    recognition.lang = spokenLanguage();
    recognition.interimResults = true;
    recognition.onresult = ({ results }) =>
      onText(
        Array.from(results, (alternatives) => alternatives[0]?.transcript ?? "")
          .join("")
          .trim(),
      );
    // Silence and a tap on stop are reported as errors too. Neither needs a message.
    recognition.onerror = ({ error }) => setProblem(PROBLEMS[error] ?? null);
    recognition.onend = () => {
      active.current = null;
      setListening(false);
    };
    active.current = recognition;
    setProblem(null);
    setListening(true);
    recognition.start();
  }, [onText]);

  const stop = useCallback(() => active.current?.stop(), []);
  /** Drops what is still being heard, so a late result cannot refill a box that was just sent. */
  const cancel = useCallback(() => {
    if (active.current) active.current.onresult = null;
    active.current?.abort();
  }, []);

  return { supported, listening, problem, start, stop, cancel };
}
