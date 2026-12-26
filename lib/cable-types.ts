import type { Line, Pt } from "./engine";
import { colorFor } from "./colors";
import { adminColorOf, categoryOrder, displayLayerName, displayLineName, OTHER_COLOR, utilityCategory } from "./utility";

export { displayLayerName, displayLineName };

// What the list shows (no points, so it stays small even with hundreds of lines).
// `layer` is the raw kind name as saved from the drawing; screens show its clean
// utility category (displayLayerName) so old layouts need no re-upload.
export type CableSummary = {
  id: string; name: string; project: string; layer: string; color: string; zone: number; lengthM: number;
  minE: number; maxE: number; minN: number; maxN: number; updatedAt: string;
};
export type CableFull = CableSummary & { points: [number, number][] };

// One colour per kind as shown (clean category, or the original name when unrecognised).
// An admin-chosen colour (marked, see lib/utility.ts) wins; then the category's
// standard colour; unrecognised kinds keep a colour saved on their lines, else palette.
export function layerColors(items: { layer: string; color: string; name: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const it of items) {
    const shown = displayLayerName(it.layer);
    const admin = adminColorOf(it.color);
    if (admin) out.set(shown, admin);
    else if (!out.has(shown)) {
      const category = utilityCategory(it.layer);
      out.set(shown, category ? category.color : /^#[0-9a-fA-F]{6}$/.test(it.color) ? it.color : "");
    } else if (!out.get(shown) && /^#[0-9a-fA-F]{6}$/.test(it.color)) out.set(shown, it.color);
  }
  let i = 0;
  for (const [layer, color] of out) { if (!color) out.set(layer, layer === "Other" ? OTHER_COLOR : colorFor(layer, i)); i++; }
  return out;
}

export function toLines(cables: CableFull[]): Line[] {
  const colors = layerColors(cables);
  return cables.map((c) => {
    const shown = displayLayerName(c.layer);
    return {
      id: c.id, name: displayLineName(c.name, c.layer), layer: shown, color: colors.get(shown),
      pts: c.points.map(([e, n]): Pt => ({ e, n })),
    };
  });
}

// A layout = everything saved under one project name: one drawing with many separate lines.
export type Layout = {
  key: string; project: string; name: string; zone: number; lines: number; lengthM: number;
  layers: { layer: string; color: string; count: number }[]; // layer = clean category as shown
  minE: number; maxE: number; minN: number; maxN: number; search: string;
};
export const UNGROUPED = "__ungrouped";
export const layoutKey = (project: string) => project || UNGROUPED;
export const projectOf = (key: string) => (key === UNGROUPED ? "" : key);

export function groupLayouts(cables: CableSummary[]): Layout[] {
  const by = new Map<string, CableSummary[]>();
  for (const c of cables) by.set(c.project, [...(by.get(c.project) ?? []), c]);
  return [...by.entries()].map(([project, items]) => {
    const colors = layerColors(items);
    const counts = new Map<string, number>();
    for (const c of items) { const shown = displayLayerName(c.layer); counts.set(shown, (counts.get(shown) ?? 0) + 1); }
    const name = project || "Ungrouped lines";
    return {
      key: layoutKey(project), project, name, zone: items[0].zone, lines: items.length,
      lengthM: items.reduce((s, c) => s + c.lengthM, 0),
      layers: [...counts].map(([layer, count]) => ({ layer, count, color: colors.get(layer) ?? OTHER_COLOR }))
        .sort((a, b) => categoryOrder(a.layer) - categoryOrder(b.layer) || a.layer.localeCompare(b.layer)),
      minE: Math.min(...items.map((c) => c.minE)), maxE: Math.max(...items.map((c) => c.maxE)),
      minN: Math.min(...items.map((c) => c.minN)), maxN: Math.max(...items.map((c) => c.maxN)),
      search: `${name} ${items.map((c) => `${c.name} ${displayLineName(c.name, c.layer)} ${c.layer} ${displayLayerName(c.layer)}`).join(" ")}`.toLowerCase(),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// Length and bounding box of a line, used when saving and when previewing a DXF.
export function measure(points: [number, number][]) {
  let lengthM = 0;
  for (let i = 1; i < points.length; i++) lengthM += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const es = points.map((p) => p[0]), ns = points.map((p) => p[1]);
  return { lengthM, minE: Math.min(...es), maxE: Math.max(...es), minN: Math.min(...ns), maxN: Math.max(...ns) };
}
