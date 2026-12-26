import { utilityCategory } from "./utility";

// Default map colours by kind of line: the standard colour of the utility category the
// layer name maps to (see lib/utility.ts). The admin can change any colour.
const PALETTE = ["#00acc1", "#fb8c00", "#3949ab", "#d81b60", "#546e7a", "#c0ca33", "#6d4c41", "#43a047"];

// The standard colour when the name is a known utility, or null when it is not recognised.
export function utilityColor(layer: string): string | null {
  return utilityCategory(layer)?.color ?? null;
}

export function colorFor(layer: string, index: number): string {
  return utilityColor(layer) ?? PALETTE[index % PALETTE.length];
}
