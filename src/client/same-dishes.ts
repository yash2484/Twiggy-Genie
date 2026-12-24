interface Line {
  dish_id: string;
  quantity: number;
  for?: string;
}

/**
 * Whether a quote still covers the cart. Names are left out on purpose: a friend who renames
 * themselves changes no food, and the server keeps the quote.
 */
export function sameDishes(one: readonly Line[], other: readonly Line[]): boolean {
  return fingerprint(one) === fingerprint(other);
}

/** Which dishes and how many, as text, to tell whether anything changed. */
export const fingerprint = (lines: readonly Line[]) =>
  lines
    .map(({ dish_id, quantity }) => `${dish_id}x${quantity}`)
    .sort()
    .join();
