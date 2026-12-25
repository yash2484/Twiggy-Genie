"use client";

import { type ReactNode, type RefObject, useEffect, useRef } from "react";

/** Keeps a CSS variable at the height of something that covers the bottom of the page. */
export function useCoveredHeight(name: `--${string}`): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cover = ref.current;
    if (!cover) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty(name, `${cover.offsetHeight}px`);
    });
    // Its padding covers the page too.
    observer.observe(cover, { box: "border-box" });
    return () => observer.disconnect();
  }, [name]);
  return ref;
}

/** The bottom bars on phones. Genie's message box sits on top of them. */
export function Dock({ children }: { children: ReactNode }) {
  const ref = useCoveredHeight("--dock-height");
  return (
    <div ref={ref} className="sticky bottom-0 z-20">
      {children}
    </div>
  );
}
