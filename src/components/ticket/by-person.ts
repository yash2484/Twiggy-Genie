interface Line {
  line_total: number;
  /** The friend who picked it. Missing on the buyer's own dishes. */
  for?: string;
}

/** The buyer's own dishes first, under no name, then each friend's under theirs. */
export function byPerson<T extends Line>(lines: readonly T[]): { friend: string; lines: T[] }[] {
  const people = new Map<string, T[]>([["", []]]);
  for (const line of lines) {
    const friend = line.for ?? "";
    people.set(friend, [...(people.get(friend) ?? []), line]);
  }
  return [...people]
    .map(([friend, theirs]) => ({ friend, lines: theirs }))
    .filter((person) => person.lines.length > 0);
}

/** How many portions a friend has on the cart. Names are unique within a group. */
export function portionsFor(name: string, lines: readonly { quantity: number; for?: string }[]) {
  return lines.reduce((sum, line) => (line.for === name ? sum + line.quantity : sum), 0);
}

/** What the buyer's own limit is measured against. Friends' dishes do not count. */
export function ownTotal(lines: readonly Line[]): number {
  return lines.reduce((sum, line) => (line.for ? sum : sum + line.line_total), 0);
}
