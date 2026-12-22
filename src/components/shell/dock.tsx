"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** The bottom bars on phones. Publishes its height so Genie's message box can sit on top of it. */
export function Dock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dock = ref.current;
    if (!dock) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty("--dock-height", `${dock.offsetHeight}px`);
    });
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="sticky bottom-0 z-20">
      {children}
    </div>
  );
}
