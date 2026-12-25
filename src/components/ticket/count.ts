export const COUNT_MS = 380;

/**
 * The amount on screen `t` of the way through counting, easing out. Between two whole amounts it
 * stays in whole rupees, so paise never flicker past.
 */
export function countAt(from: number, to: number, t: number): number {
  if (t >= 1) return to;
  const eased = 1 - (1 - Math.max(0, t)) ** 3;
  const value = from + (to - from) * eased;
  return Number.isInteger(from) && Number.isInteger(to)
    ? Math.round(value)
    : Math.round(value * 100) / 100;
}
