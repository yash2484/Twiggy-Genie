/** Dishes Genie has really seen, by id. The only source of names and prices in its replies. */
export type KnownDishes = Map<string, { name: string; price: number }>;

const REF = /\[(D\d{4,})\]/;
export const refsIn = (text: string): string[] =>
  [...text.matchAll(new RegExp(REF, "g"))].map(([, id = ""]) => id);

/** The end of a chunk that could still turn into a reference. */
const PARTIAL_REF = /\[(D\d*)?$/;

/**
 * The model writes `[D0001]` and this writes the dish's real name and price. A model that has to
 * point at a dish cannot invent one: an id that no tool returned is dropped, not shown.
 *
 * It works on a stream, so it holds back only what might still be part of a reference.
 */
export class DishRefs {
  readonly mentioned = new Set<string>();
  #held = "";

  constructor(private readonly known: KnownDishes) {}

  push(delta: string): string {
    this.#held += delta;
    let ready = "";
    for (let match = REF.exec(this.#held); match; match = REF.exec(this.#held)) {
      const [ref, id = ""] = match;
      const dish = this.known.get(id);
      let rest = this.#held.slice(match.index + ref.length);
      if (dish) {
        // Models like to write the name after the id as well. Wait until that can be ruled out.
        const written = rest.trimStart().toLowerCase();
        const name = dish.name.toLowerCase();
        if (written.length < name.length && name.startsWith(written)) {
          ready += this.#held.slice(0, match.index);
          this.#held = this.#held.slice(match.index);
          return ready;
        }
        if (written.startsWith(name)) rest = rest.trimStart().slice(name.length);
        this.mentioned.add(id);
      }
      ready += this.#held.slice(0, match.index) + (dish ? `${dish.name} at ₹${dish.price}` : "");
      this.#held = rest;
    }
    const partial = PARTIAL_REF.exec(this.#held);
    const cut = partial ? partial.index : this.#held.length;
    ready += this.#held.slice(0, cut);
    this.#held = this.#held.slice(cut);
    return ready;
  }

  /** The stream ended, so nothing held back can grow any more. */
  end(): string {
    const held = this.#held;
    this.#held = "";
    const match = REF.exec(held);
    if (!match) return PARTIAL_REF.test(held) ? "" : held;
    const [ref, id = ""] = match;
    const dish = this.known.get(id);
    if (!dish) return held.slice(ref.length);
    this.mentioned.add(id);
    return `${dish.name} at ₹${dish.price}${held.slice(ref.length)}`;
  }
}
