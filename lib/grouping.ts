import { utilityColor } from "./colors";
import { categoryOrder, hasExplicitUtility, isProposedWork, kindColor, utilityCategory } from "./utility";
import { cleanLayer } from "./dxf";
import type { SourceLine } from "./drawing";

// How the lines from an upload become "kinds" (the things you can name, colour, show and hide on site).
//
// A sheet links xref drawings, and inside one xref the utilities are often separated by LAYER
// (one combined-utilities drawing: PW layer, ETC layer, IRR layer...). Grouping that by file would
// combine every utility into one kind, so the automatic choice looks inside each drawing first:
// - a drawing with several utility layers -> one kind per layer inside each drawing
// - every drawing holding a single layer  -> one kind per drawing (the file is the utility)
export type GroupMode = "file" | "layer";
export type LineGroup = {
  key: string;
  label: string; // suggested kind name; the admin can rename it
  color: string;
  proposed?: boolean; // proposed/future work, shown as its own kind so it can be unticked in one box
  items: { line: SourceLine; include: boolean }[]; // include=false: starts unticked (not a utility layer)
};

const clean = (l: SourceLine) => cleanLayer(l.layer ?? "0");

// Layers that are drawing furniture, not utilities: road edges, boundaries, text, dimensions...
// Matched by whole word, and a known utility word wins ("ROAD_CROSSING_PW" is still water).
const NON_UTILITY = new Set([
  "road", "roads", "rd", "edge", "edges", "kerb", "curb", "boundary", "boundaries", "bnd", "plot", "building", "buildings", "bldg",
  "text", "txt", "dim", "dims", "dimension", "dimensions", "anno", "annotation", "annotations", "title", "grid",
  "survey", "topo", "topographic", "centerline", "centreline", "hatch", "defpoints",
  "frame", "legend", "table", "chainage", "profile", "section", "pavement", "footpath",
  "carriageway", "median", "shoulder", "slope", "contour", "fence", "wall", "north",
  "scale", "viewport", "paper", "sheet", "drawing", "xref", "temp", "temporary",
  "cabin", "mosque", "barrier", "level",
]);
// Furniture words drawings glue into one token ("ROADUPSTANDKERB", "COMPOUNDWALL").
const NON_UTILITY_GLUED = ["kerb", "curb", "yellowline", "border"];
export function isNonUtilityLayer(layer: string): boolean {
  const name = cleanLayer(layer);
  // A utility named in the layer wins ("ROAD_CROSSING_PW" is water), but merely
  // sitting in a utility drawing does not: "ST Defpoints" is still furniture.
  if (hasExplicitUtility(name)) return false;
  return name.toLowerCase().split(/[^a-z0-9]+/).some((t) =>
    NON_UTILITY.has(t) || NON_UTILITY_GLUED.some((g) => t.includes(g)) || t.endsWith("wall") || t.endsWith("shed"));
}

// A layer name that says nothing about which utility it is ("PIPE" inside the irrigation drawing):
// the drawing's name is the better kind name then.
const GENERIC = /^(0|pipe|pipes|line|lines|duct|ducts|cable|cables|utility|utilities|util|main|network|existing|proposed|ex|pr|new|future)[\s_-]*\d*$/i;

export function autoGroupMode(lines: SourceLine[]): GroupMode {
  const layersBySource = new Map<string, Set<string>>();
  for (const l of lines) {
    if (isNonUtilityLayer(l.layer ?? "0")) continue; // furniture does not force layer grouping
    const set = layersBySource.get(l.source) ?? new Set<string>();
    set.add(clean(l).toLowerCase());
    layersBySource.set(l.source, set);
  }
  return [...layersBySource.values()].some((s) => s.size > 1) ? "layer" : "file";
}

export function groupLines(lines: SourceLine[], mode: GroupMode): LineGroup[] {
  const multi = new Set(lines.map((l) => l.source)).size > 1;
  type Group = { label: string; source: string; hint: string; category: string | null; proposed: boolean; items: LineGroup["items"] };
  const byKey = new Map<string, Group>();
  for (const line of lines) {
    const layer = clean(line);
    // Clean utility category: read the layer first ("Etisalat Future Duct" inside the
    // water drawing is still Etisalat), then the drawing name for layers that say
    // nothing ("PIPE" in IRR, "16m Ex 2x600 HPS" in ST). Lines of one category merge
    // into one kind — "ET etisalat DUCT" and "ET BOX" are both just Etisalat on site.
    // Unrecognised layers keep their own kind and original name.
    // Proposed/future work gets its own kind per utility ("Storm Water (Proposed)")
    // so the admin can untick it all with one box — but it starts ticked: whether
    // proposed work belongs in the layout is the admin's choice, never forced.
    const category = isNonUtilityLayer(line.layer ?? "0") ? null
      : utilityCategory(layer) ?? utilityCategory(line.source);
    const proposed = !!category && isProposedWork(layer);
    const key = category ? `cat:${category.name}${proposed ? ":proposed" : ""}` : mode === "file" ? line.source : `${line.source}|${layer.toLowerCase()}`;
    const label = category ? `${category.name}${proposed ? " (Proposed)" : ""}` : mode === "file" || GENERIC.test(layer) ? line.source : layer;
    const group = byKey.get(key) ?? { label, source: line.source, hint: `${label} ${layer} ${line.source}`, category: category?.name ?? null, proposed, items: [] };
    // Only drawing furniture starts unticked (it is not a utility). Everything else,
    // proposed work included, starts ticked for the admin to untick as they wish.
    group.items.push({ line, include: !isNonUtilityLayer(line.layer ?? "0") });
    byKey.set(key, group);
  }
  // The same unrecognised layer name in two drawings stays two kinds, told apart by the
  // drawing name. Otherwise the layer name stands on its own.
  const labelCounts = new Map<string, number>();
  for (const g of byKey.values()) if (!g.category) labelCounts.set(g.label.toLowerCase(), (labelCounts.get(g.label.toLowerCase()) ?? 0) + 1);
  const groups = [...byKey.entries()].map(([key, g], i) => {
    const label = !g.category && multi && (labelCounts.get(g.label.toLowerCase()) ?? 0) > 1 ? `${g.label} · ${g.source}` : g.label;
    return {
    key,
    label,
    // Category colour, or the kind's own muted shade when unrecognised (never a
    // guessed utility colour, and different unknown kinds look different).
    color: g.category ? (utilityCategory(g.category)?.color as string) : kindColor(label),
    proposed: g.proposed || undefined,
    items: g.items,
    };
  });
  // Utilities first (in category order), unknown kinds next, drawing furniture last, so
  // the list reads in the order the admin cares about. Alphabetical inside each band.
  const band = (g: LineGroup) => (g.items.every((it) => !it.include) ? 2 : utilityColor(g.label) || g.items.some((it) => utilityColor(clean(it.line))) ? 0 : 1);
  return groups.sort((a, b) => band(a) - band(b) || categoryOrder(a.label) - categoryOrder(b.label) || a.label.localeCompare(b.label));
}
