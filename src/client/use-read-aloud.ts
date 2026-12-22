"use client";

import { useCallback, useEffect, useState } from "react";

const DEVANAGARI = /\p{Script=Devanagari}/u;

/** Reads a reply out loud with the browser's own voice. */
export function useReadAloud() {
  const [reading, setReading] = useState(false);

  const hush = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setReading(false);
  }, []);

  const read = useCallback((text: string) => {
    if (!("speechSynthesis" in window) || text.trim() === "") return;
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = DEVANAGARI.test(text) ? "hi-IN" : "en-IN";
    speech.onend = () => setReading(false);
    speech.onerror = () => setReading(false);
    setReading(true);
    window.speechSynthesis.speak(speech);
  }, []);

  useEffect(() => hush, [hush]);

  return { reading, read, hush };
}
