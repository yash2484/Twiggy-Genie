/**
 * Money is stored and compared as integer paise. The dataset, the MCP contract and the UI
 * speak rupees, so conversion happens once, at those edges.
 */
export const PAISE_PER_RUPEE = 100;

/** Orders strictly above this total need a second confirmation. */
export const HIGH_VALUE_THRESHOLD_PAISE = 2_000 * PAISE_PER_RUPEE;

export function rupeesToPaise(rupees: number): number {
  const paise = Math.round(rupees * PAISE_PER_RUPEE);
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Not a valid rupee amount: ${rupees}`);
  }
  return paise;
}

export function paiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

export function formatRupees(paise: number): string {
  const rupees = paiseToRupees(paise);
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
