import { unmappedColor, utilityCategory } from "./utility";

// Default map colours by kind of line: the standard colour of the utility category the
// layer name maps to (see lib/utility.ts). The admin can change any colour.
export function utilityColor(layer: string): string | null {
  return utilityCategory(layer)?.color ?? null;
}

export function colorFor(layer: string, index: number): string {
  void index;
  return utilityColor(layer) ?? unmappedColor(layer);
}

// How alike two colours look (plain RGB distance — good enough to warn that two
// kinds in one layout would be hard to tell apart on the map).
export function colorDistance(a: string, b: string): number {
  const rgb = (hex: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec((hex ?? "").trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return Infinity;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export const NEAR_COLOR_DISTANCE = 45; // only truly hard-to-tell-apart colours warn; muted unknown shades sit ~60 from Sewerage brown and must not warn by default

// The NEAREST other kind whose colour is very close to the chosen one, or null.
// (First-within-threshold named the wrong kind live: AN-GS 0 set 1 step from
// AN-GS INT warned about Irrigation, which merely came first in the list.)
// Recolouring warns about this but never blocks: the choice stays the admin's.
export function nearDuplicateColor<T extends { layer: string; color: string }>(
  chosen: string, selfLayer: string, others: T[],
): T | null {
  let best: T | null = null, bestD = NEAR_COLOR_DISTANCE;
  for (const o of others) {
    if (o.layer === selfLayer) continue;
    const d = colorDistance(chosen, o.color);
    if (d < bestD) { best = o; bestD = d; }
  }
  return best;
}
