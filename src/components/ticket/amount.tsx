"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { price } from "../food/format";
import { COUNT_MS, countAt } from "./count";

/**
 * An amount that counts to its new value while the change of cart that moved it is fresh. A screen
 * reader only ever gets where it ends.
 */
export function Amount({ value, from = null }: { value: number; from?: number | null }) {
  const [shown, setShown] = useState(from ?? value);
  // A change that comes mid-count carries on from the number on screen.
  const onScreen = useRef(shown);

  useLayoutEffect(() => {
    const show = (amount: number) => {
      onScreen.current = amount;
      setShown(amount);
    };
    const start = onScreen.current;
    const still =
      from === null || start === value || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      show(value);
      return;
    }
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = (now - began) / COUNT_MS;
      show(countAt(start, value, t));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, from]);

  if (shown === value) return price(value);
  return (
    <>
      <span aria-hidden>{price(shown)}</span>
      <span className="sr-only">{price(value)}</span>
    </>
  );
}
