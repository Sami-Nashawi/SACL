import type { LineGroup } from "@/lib/grouping";
import { orderAlong, partName } from "@/lib/order";

// The review list the admin sees before saving: one row per line, grouped by kind.
// Only drawing furniture starts unticked; proposed work is its own kind
// ("Storm Water (Proposed)") and starts ticked like everything else.
export type Row = {
  include: boolean; name: string; src: string; points: [number, number][]; n: number; total: number; custom: boolean;
};
export type Meta = Record<string, { label: string; color: string; proposed?: boolean }>; // per kind of line: its name and colour

// Lines of one kind are numbered along the road, not in drawing order: "part 1" is at one end.
export function buildRows(groups: LineGroup[]): { rows: Row[]; meta: Meta } {
  const meta = Object.fromEntries(groups.map((g) => [g.key, { label: g.label, color: g.color, proposed: g.proposed }]));
  const rows = groups.flatMap((g) => {
    const ordered = orderAlong(g.items.map((it) => it.line));
    const includeOf = new Map(g.items.map((it) => [it.line, it.include]));
    return ordered.map((l, i): Row => ({
      include: includeOf.get(l) ?? true,
      name: partName(g.label, i + 1, ordered.length),
      src: g.key, n: i + 1, total: ordered.length, custom: false,
      points: l.pts.map((p): [number, number] => [p.e, p.n]),
    }));
  });
  return { rows, meta };
}
