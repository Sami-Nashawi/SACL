"use client";
import Link from "next/link";
import { usePageTitle } from "@/lib/use-page-title";
import { fmtCount, fmtLength } from "@/lib/format";
import { useMemo, useRef, useState } from "react";
import AppHeader from "@/components/AppHeader";
import AdminTabs from "@/components/AdminTabs";
import LayoutUploader from "@/components/LayoutUploader";
import { ConfirmDialog, Dialog } from "@/components/Dialog";
import { apiFetch } from "@/lib/api";
import { cachedList, fetchList, forgetLayout } from "@/lib/cables-client";
import { useResource } from "@/lib/use-resource";
import { EmptyState, ErrorState, ListSkeleton, SlowNote, TopProgress } from "@/components/ui";
import { displayLayerName, displayLineName, groupLayouts, layerColors, type CableSummary } from "@/lib/cable-types";
import { ADMIN_LINES_PAGE, pageAdminLines } from "@/lib/admin-lines";
import { isProposedKind } from "@/lib/utility";
import { nearDuplicateColor } from "@/lib/colors";

const errorOf = async (res: Response | null, fallback: string) =>
  res ? (((await res.json().catch(() => ({}))) as { error?: string }).error ?? fallback) : "No connection. Try again.";

type Ask =
  | { kind: "rename-layout"; project: string }
  | { kind: "delete-layout"; project: string; name: string; lines: number }
  | { kind: "rename-line"; cable: CableSummary }
  | { kind: "delete-line"; cable: CableSummary };

// The lines of one layout, behind "Colours and lines": colour per kind, then a
// searchable, paged line list. A big layout has thousands of lines — rendering
// every row (each with Rename/Delete) is slow and one misclick from damage, so
// only a page at a time is shown, sorted by kind and number.
function LayoutLines({ project, cables, colors, kinds, onColor, onRenameLine, onDeleteLine }: {
  project: string;
  cables: CableSummary[];
  colors: Map<string, string>;
  kinds: { layer: string; color: string; count: number }[];
  onColor: (layer: string, color: string) => void;
  onRenameLine: (c: CableSummary) => void;
  onDeleteLine: (c: CableSummary) => void;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(ADMIN_LINES_PAGE);
  const [picked, setPicked] = useState<Record<string, string>>({}); // colour being chosen, for the near-duplicate warning
  const colorOf = (x: { layer: string; color: string }) => picked[x.layer] ?? colors.get(x.layer) ?? x.color;
  const { total, rows } = pageAdminLines(cables, query, shown);
  return (
    <details className="sublist">
      <summary>Colours and lines</summary>
      {kinds.map((x) => {
        const near = picked[x.layer] ? nearDuplicateColor(picked[x.layer], x.layer, kinds.map((k) => ({ layer: k.layer, color: colorOf(k) }))) : null;
        return (
        <div key={x.layer}>
          <div className="layerhead">
            <input type="color" defaultValue={colors.get(x.layer) ?? x.color}
              onChange={(e) => { setPicked((m) => ({ ...m, [x.layer]: e.target.value })); onColor(x.layer, e.target.value); }}
              aria-label={`Colour for ${x.layer || "other"}`} />
            <span className={`swatch${isProposedKind(x.layer) ? " proposed" : ""}`} style={{ background: colorOf(x) }} />
            <b>{x.layer || "Other"}</b><span className="meta">{fmtCount(x.count)} {x.count === 1 ? "line" : "lines"}</span>
          </div>
          {near && <p className="note warn-note" role="status">Very close to the {near.layer || "Other"} colour — the two kinds will be hard to tell apart on the map. It is saved anyway if you keep it.</p>}
        </div>
        );
      })}
      <label className="field">Search lines
        <input type="search" value={query} placeholder="e.g. Etisalat 12" aria-label={`Search lines in ${project || "this layout"}`}
          onChange={(e) => { setQuery(e.target.value); setShown(ADMIN_LINES_PAGE); }} />
      </label>
      <p className="note" role="status">
        {total === 0 ? "No lines match that search."
          : `Showing ${fmtCount(rows.length)} of ${fmtCount(total)} ${total === 1 ? "line" : "lines"}${query.trim() ? " matching your search" : ""}.`}
      </p>
      {rows.map((c) => (
        <div key={c.id} className="cablerow lines">
          <span className={`swatch${isProposedKind(displayLayerName(c.layer, c.name)) ? " proposed" : ""}`} style={{ background: colors.get(displayLayerName(c.layer, c.name)) }} />
          <span>{displayLineName(c.name, c.layer)} <span className="meta">· {fmtLength(c.lengthM)}</span></span>
          <span className="actions">
            <button className="btn sm" onClick={() => onRenameLine(c)}>Rename</button>
            <button className="btn sm danger" onClick={() => onDeleteLine(c)}>Delete</button>
          </span>
        </div>
      ))}
      {rows.length < total && (
        <button type="button" className="btn sm" onClick={() => setShown((n) => n + ADMIN_LINES_PAGE)}>
          Show {fmtCount(Math.min(ADMIN_LINES_PAGE, total - rows.length))} more
        </button>
      )}
    </details>
  );
}

// Admin: add layouts from drawings (see LayoutUploader), and manage saved layouts.
export default function Admin() {
  usePageTitle("Manage layouts");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [draft, setDraft] = useState("");
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const res = useResource(fetchList, cachedList);
  const cables = useMemo(() => res.data?.cables ?? [], [res.data]);
  const reload = res.reload;
  const layouts = useMemo(() => groupLayouts(cables), [cables]);

  const send = async (url: string, method: string, body?: unknown) => {
    const res = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    if (res?.ok) await reload(); // fresh cards before any success is shown — no stale flash
    else setMsg({ ok: false, text: await errorOf(res, "Something went wrong") });
    return !!res?.ok;
  };
  const openRenameLayout = (project: string) => { setDraft(project); setAsk({ kind: "rename-layout", project }); };
  const openRenameLine = (cable: CableSummary) => { setDraft(displayLineName(cable.name, cable.layer)); setAsk({ kind: "rename-line", cable }); };

  const submitAsk = async () => {
    if (!ask) return;
    const name = draft.trim();
    if (ask.kind === "rename-layout") {
      if (name && name !== ask.project && (await send("/api/layouts", "PATCH", { from: ask.project, to: name }))) { forgetLayout(ask.project); forgetLayout(name); }
    } else if (ask.kind === "delete-layout") {
      if (await send(`/api/layouts?name=${encodeURIComponent(ask.project)}`, "DELETE")) forgetLayout(ask.project);
    } else if (ask.kind === "rename-line") {
      const shown = displayLineName(ask.cable.name, ask.cable.layer);
      if (name && name !== shown && name !== ask.cable.name && (await send(`/api/cables/${ask.cable.id}`, "PATCH", { name }))) forgetLayout(ask.cable.project);
    } else if (ask.kind === "delete-line") {
      if (await send(`/api/cables/${ask.cable.id}`, "DELETE")) forgetLayout(ask.cable.project);
    }
    setAsk(null);
  };
  // Colour pickers fire while you drag, so wait until you stop before saving.
  const changeColor = (project: string, layer: string, color: string) => {
    const k = `${project}|${layer}`;
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(async () => { if (await send("/api/layouts", "PATCH", { project, layer, color })) forgetLayout(project); }, 600);
  };

  return (
    <>
      <AppHeader title="Manage" back />
      <main>
        <TopProgress active={res.refreshing && !!res.data} />
        <div className="pagehead">
          <span className="eyebrow">Administration</span>
          <h1 className="pagetitle">Manage layouts</h1>
          <p className="pagesub">Add layouts from drawings, then rename, recolour or delete what is saved. Changes apply to everyone.</p>
        </div>
        <AdminTabs active="cables" />
        <LayoutUploader existing={layouts.map((l) => l.project).filter(Boolean)} onSaved={async (project) => { forgetLayout(project); await reload(); }} />
        <section className="list">
          {msg && <p role="alert" className="alert">{msg.text}</p>}
          <div className="sectionhead">
            <h2 className="h2">Saved layouts</h2>
            {res.data && <span className="count">{fmtCount(layouts.length)} {layouts.length === 1 ? "layout" : "layouts"} · {fmtCount(cables.length)} {cables.length === 1 ? "line" : "lines"}</span>}
          </div>
          {!res.data && !res.error && <><ListSkeleton rows={2} /><SlowNote show={res.slow} /></>}
          {!res.data && res.error && <ErrorState message={res.error} onRetry={reload} />}
          {res.data && layouts.length === 0 && <EmptyState title="No layouts yet" text="Choose a drawing above to add your first layout." />}
          {layouts.map((l) => {
            const mine = cables.filter((c) => c.project === l.project);
            const colors = layerColors(mine);
            return (
              <div key={l.key} className="item static">
                <span className="rowhead"><b>{l.name}</b><span className="badge neutral">UTM zone {l.zone}</span></span>
                <span className="meta">{fmtCount(l.lines)} {l.lines === 1 ? "line" : "lines"} · {fmtLength(l.lengthM)} · {fmtCount(l.layers.length)} {l.layers.length === 1 ? "kind" : "kinds"}</span>
                <span className="chips static">
                  {l.layers.map((x) => <span key={x.layer} className="chip"><span className={`swatch${isProposedKind(x.layer) ? " proposed" : ""}`} style={{ background: x.color }} />{x.layer || "Other"} <span className="meta">{fmtCount(x.count)}</span></span>)}
                </span>
                <span className="actions">
                  <Link className="btn sm primary" href={`/locate/${encodeURIComponent(l.key)}`}>Open</Link>
                  {l.project && <button className="btn sm" onClick={() => openRenameLayout(l.project)}>Rename</button>}
                  <span className="spacer" />
                  <button className="btn sm danger" onClick={() => setAsk({ kind: "delete-layout", project: l.project, name: l.name, lines: l.lines })}>Delete</button>
                </span>
                <LayoutLines project={l.project} cables={mine} colors={colors} kinds={l.layers}
                  onColor={(layer, color) => changeColor(l.project, layer, color)}
                  onRenameLine={openRenameLine}
                  onDeleteLine={(cable) => setAsk({ kind: "delete-line", cable })} />
              </div>
            );
          })}
        </section>
      </main>
      {ask?.kind === "rename-layout" && (
        <Dialog title="Rename layout" onClose={() => setAsk(null)}>
          <form className="dialogform" onSubmit={(e) => { e.preventDefault(); submitAsk(); }}>
            <label className="field">New name for this layout
              <input value={draft} onChange={(e) => setDraft(e.target.value)} required />
            </label>
            <span className="actions dialogactions">
              <button type="button" className="btn" onClick={() => setAsk(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={!draft.trim()}>Rename</button>
            </span>
          </form>
        </Dialog>
      )}
      {ask?.kind === "rename-line" && (
        <Dialog title="Rename line" onClose={() => setAsk(null)}>
          <form className="dialogform" onSubmit={(e) => { e.preventDefault(); submitAsk(); }}>
            <label className="field">New name for this line
              <input value={draft} onChange={(e) => setDraft(e.target.value)} required />
            </label>
            <span className="actions dialogactions">
              <button type="button" className="btn" onClick={() => setAsk(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={!draft.trim()}>Rename</button>
            </span>
          </form>
        </Dialog>
      )}
      {ask?.kind === "delete-layout" && (
        <ConfirmDialog title="Delete layout?" confirmLabel="Delete layout" onCancel={() => setAsk(null)} onConfirm={submitAsk}
          text={`Delete the layout "${ask.name}" and all its ${fmtCount(ask.lines)} ${ask.lines === 1 ? "line" : "lines"}, for everyone? This cannot be undone.`} />
      )}
      {ask?.kind === "delete-line" && (
        <ConfirmDialog title="Delete line?" confirmLabel="Delete line" onCancel={() => setAsk(null)} onConfirm={submitAsk}
          text={`Delete "${displayLineName(ask.cable.name, ask.cable.layer)}" (${fmtLength(ask.cable.lengthM)}) for everyone? This cannot be undone.`} />
      )}
    </>
  );
}
