import type { LineGroup } from "@/lib/grouping";
import { isNonUtilityLayer } from "@/lib/grouping";
import { isProposedWork } from "@/lib/utility";
import { orderAlong, partName } from "@/lib/order";

// The review list the admin sees before saving: one row per line, grouped by kind.
// A row that starts unticked says why, so the review caption can tell drawing
// furniture apart from proposed/future work.
export type Row = {
  include: boolean; name: string; src: string; points: [number, number][]; n: number; total: number; custom: boolean;
  untickedReason?: "proposed" | "non-utility";
};
export type Meta = Record<string, { label: string; color: string }>; // per kind of line: its name and colour

// Lines of one kind are numbered along the road, not in drawing order: "part 1" is at one end.
export function buildRows(groups: LineGroup[]): { rows: Row[]; meta: Meta } {
  const meta = Object.fromEntries(groups.map((g) => [g.key, { label: g.label, color: g.color }]));
  const rows = groups.flatMap((g) => {
    const ordered = orderAlong(g.items.map((it) => it.line));
    const includeOf = new Map(g.items.map((it) => [it.line, it.include]));
    return ordered.map((l, i): Row => {
      const include = includeOf.get(l) ?? true;
      return {
        include,
        name: partName(g.label, i + 1, ordered.length),
        src: g.key, n: i + 1, total: ordered.length, custom: false,
        points: l.pts.map((p): [number, number] => [p.e, p.n]),
        untickedReason: include ? undefined : isProposedWork(l.layer ?? "") && !isNonUtilityLayer(l.layer ?? "0") ? "proposed" : "non-utility",
      };
    });
  });
  return { rows, meta };
}
