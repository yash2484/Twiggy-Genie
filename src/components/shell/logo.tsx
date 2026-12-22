/** A slip off the order pad with a curry leaf on it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <path
        d="M5 4.5 7.2 3l2.2 1.5L11.6 3l2.2 1.5L16 3l2.2 1.5L20.4 3l2.2 1.5L24.800 3 27 4.500v23L24.800 29l-2.200-1.500L20.400 29l-2.200-1.500L16 29l-2.200-1.500L11.600 29l-2.200-1.500L7.200 29 5 27.500Z"
        fill="var(--color-canary)"
      />
      <path
        d="M10.500 22.500C9 14 13.500 9 22 8.800c.5 8-3.500 13.200-9.700 12.700"
        fill="var(--color-leaf-700)"
      />
      <path
        d="M9.500 24.500c1.700-5 4.600-8.600 8.700-11.200"
        fill="none"
        stroke="var(--color-leaf-950)"
        strokeWidth="1.500"
        strokeLinecap="round"
      />
    </svg>
  );
}
