"use client";
import Link from "next/link";
import { usePageTitle } from "@/lib/use-page-title";
import { fmtLength } from "@/lib/format";
import { useEffect, useMemo, useRef, useState } from "react";
import AppHeader from "@/components/AppHeader";
import AdminTabs from "@/components/AdminTabs";
import LayoutUploader from "@/components/LayoutUploader";
import { apiFetch } from "@/lib/api";
import { cachedList, fetchList, forgetLayout } from "@/lib/cables-client";
import { useResource } from "@/lib/use-resource";
import { EmptyState, ErrorState, ListSkeleton, SlowNote, TopProgress } from "@/components/ui";
import { displayLayerName, displayLineName, groupLayouts, layerColors, type CableSummary } from "@/lib/cable-types";

const errorOf = async (res: Response | null, fallback: string) =>
  res ? (((await res.json().catch(() => ({}))) as { error?: string }).error ?? fallback) : "No connection. Try again.";

// Admin: add layouts from drawings (see LayoutUploader), and manage saved layouts.
export default function Admin() {
  usePageTitle("Manage layouts");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const res = useResource(fetchList, cachedList);
  const cables = useMemo(() => res.data?.cables ?? [], [res.data]);
  const reload = res.reload;
  const layouts = useMemo(() => groupLayouts(cables), [cables]);

  const send = async (url: string, method: string, body?: unknown) => {
    const res = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    if (res?.ok) reload(); else setMsg({ ok: false, text: await errorOf(res, "Something went wrong") });
    return !!res?.ok;
  };
  const renameLayout = async (project: string) => {
    const to = prompt("New name for this layout", project);
    if (to && to !== project && (await send("/api/layouts", "PATCH", { from: project, to }))) { forgetLayout(project); forgetLayout(to); }
  };
  const deleteLayout = async (project: string, name: string) => {
    if (confirm(`Delete the layout "${name}" and all its lines, for everyone?`) && (await send(`/api/layouts?name=${encodeURIComponent(project)}`, "DELETE"))) forgetLayout(project);
  };
  const renameLine = async (c: CableSummary) => {
    const shown = displayLineName(c.name, c.layer);
    const name = prompt("New name for this line", shown);
    if (name && name !== shown && name !== c.name && (await send(`/api/cables/${c.id}`, "PATCH", { name }))) forgetLayout(c.project);
  };
  const deleteLine = async (c: CableSummary) => {
    if (confirm(`Delete "${displayLineName(c.name, c.layer)}" for everyone?`) && (await send(`/api/cables/${c.id}`, "DELETE"))) forgetLayout(c.project);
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
        <LayoutUploader existing={layouts.map((l) => l.project).filter(Boolean)} onSaved={(project) => { forgetLayout(project); reload(); }} />
        <section className="list">
          {msg && <p role="alert" className="alert">{msg.text}</p>}
          <div className="sectionhead">
            <h2 className="h2">Saved layouts</h2>
            {res.data && <span className="count">{layouts.length} {layouts.length === 1 ? "layout" : "layouts"} · {cables.length} {cables.length === 1 ? "line" : "lines"}</span>}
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
                <span className="meta">{l.lines} {l.lines === 1 ? "line" : "lines"} · {fmtLength(l.lengthM)} · {l.layers.length} {l.layers.length === 1 ? "kind" : "kinds"}</span>
                <span className="chips static">
                  {l.layers.map((x) => <span key={x.layer} className="chip"><span className="swatch" style={{ background: x.color }} />{x.layer || "Other"} <span className="meta">{x.count}</span></span>)}
                </span>
                <span className="actions">
                  <Link className="btn sm primary" href={`/locate/${encodeURIComponent(l.key)}`}>Open</Link>
                  {l.project && <button className="btn sm" onClick={() => renameLayout(l.project)}>Rename</button>}
                  <span className="spacer" />
                  <button className="btn sm danger" onClick={() => deleteLayout(l.project, l.name)}>Delete</button>
                </span>
                <details className="sublist">
                  <summary>Colours and lines</summary>
                  {l.layers.map((x) => (
                    <div key={x.layer} className="layerhead">
                      <input type="color" defaultValue={colors.get(x.layer) ?? x.color} onChange={(e) => changeColor(l.project, x.layer, e.target.value)} aria-label={`Colour for ${x.layer || "other"}`} />
                      <b>{x.layer || "Other"}</b><span className="meta">{x.count} {x.count === 1 ? "line" : "lines"}</span>
                    </div>
                  ))}
                  {mine.map((c) => (
                    <div key={c.id} className="cablerow lines">
                      <span className="swatch" style={{ background: colors.get(displayLayerName(c.layer)) }} />
                      <span>{displayLineName(c.name, c.layer)} <span className="meta">{fmtLength(c.lengthM)}</span></span>
                      <span className="actions">
                        <button className="btn sm" onClick={() => renameLine(c)}>Rename</button>
                        <button className="btn sm danger" onClick={() => deleteLine(c)}>Delete</button>
                      </span>
                    </div>
                  ))}
                </details>
              </div>
            );
          })}
        </section>
      </main>
    </>
  );
}
