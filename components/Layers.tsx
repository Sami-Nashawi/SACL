"use client";
import { useMemo } from "react";
import { fmtCount, fmtDistance } from "@/lib/format";
import { isProposedKind } from "@/lib/utility";
import type { Line } from "@/lib/engine";


// One chip per kind of line (Etisalat, Irrigation, Water ...), plus an All chip.
// Tap to hide or show a kind on the map and in detection; All brings everything back.
// The row scrolls sideways with a fade at the edge so a cut-off chip reads as
// "more this way", not as a clipped layout.
export function LayerChips({ lines, hidden, onToggle, onShowAll }: {
  lines: Line[]; hidden: string[]; onToggle: (layer: string) => void; onShowAll: () => void;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, { layer: string; color: string; count: number }>();
    for (const l of lines) {
      const k = l.layer ?? "";
      m.set(k, { layer: k, color: m.get(k)?.color ?? l.color ?? "#888", count: (m.get(k)?.count ?? 0) + 1 });
    }
    return [...m.values()];
  }, [lines]);
  if (!groups.length) return null;
  return (
    <div className="chips-wrap">
      <div className="chips" role="group" aria-label="Show or hide kinds of lines">
        <button className="chip allchip" aria-pressed={hidden.length === 0} onClick={onShowAll}>
          All <span className="meta">{fmtCount(lines.length)}</span>
        </button>
        {groups.map((g) => (
          <button key={g.layer} className="chip" aria-pressed={!hidden.includes(g.layer)} onClick={() => onToggle(g.layer)}>
            <span className={`swatch${isProposedKind(g.layer) ? " proposed" : ""}`} style={{ background: g.color }} />
            {g.layer || "Other"} <span className="meta">{fmtCount(g.count)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export type Other = { id: string; name: string; layer: string; color: string; d: number };

// The next nearest lines. Several services often run side by side, so this is a safety check as well as a shortcut.
// Far from everything they are the *nearest* lines, not "nearby" ones — say so.
export function NearbyLines({ others, onLock }: { others: Other[]; onLock: (id: string) => void }) {
  if (!others.length) return null;
  const far = others[0].d > 500;
  return (
    <section className="card details nearby-card">
      <div className="sectionhead"><h2 className="h2">{far ? "Nearest lines" : "Other lines nearby"}</h2><span className="count">Tap to lock</span></div>
      {others[0].d <= 5 && <p className="banner warn">{others[0].name} is also very close ({fmtDistance(others[0].d)}). Check both before digging.</p>}
      {others.map((o) => (
        <button key={o.id} className="nearrow" onClick={() => onLock(o.id)}>
          <span className={`swatch${isProposedKind(o.layer) ? " proposed" : ""}`} style={{ background: o.color }} />
          <b>{o.name}</b>
          <span className="meta">{o.layer && o.layer !== o.name ? `${o.layer} · ` : ""}{fmtDistance(o.d)}</span>
          <span className="locktag">Lock</span>
        </button>
      ))}
    </section>
  );
}
