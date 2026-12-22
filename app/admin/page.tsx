"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import AccountMenu from "@/components/AccountMenu";
import AdminTabs from "@/components/AdminTabs";
import LayoutUploader from "@/components/LayoutUploader";
import { apiFetch } from "@/lib/api";
import { cachedList, fetchList, forgetLayout } from "@/lib/cables-client";
import { useResource } from "@/lib/use-resource";
import { EmptyState, ErrorState, ListSkeleton, SlowNote, TopProgress } from "@/components/ui";
import { groupLayouts, layerColors, type CableSummary } from "@/lib/cable-types";

const fmt = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`);
const errorOf = async (res: Response | null, fallback: string) =>
  res ? (((await res.json().catch(() => ({}))) as { error?: string }).error ?? fallback) : "No connection. Try again.";

// Admin: add layouts from drawings (see LayoutUploader), and manage saved layouts.
export default function Admin() {
  useEffect(() => { document.title = "Manage layouts · Cable Locator"; }, []);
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
    const name = prompt("New name for this line", c.name);
    if (name && name !== c.name && (await send(`/api/cables/${c.id}`, "PATCH", { name }))) forgetLayout(c.project);
  };
  const deleteLine = async (c: CableSummary) => {
    if (confirm(`Delete "${c.name}" for everyone?`) && (await send(`/api/cables/${c.id}`, "DELETE"))) forgetLayout(c.project);
  };
  // Colour pickers fire while you drag, so wait until you stop before saving.
  const changeColor = (project: string, layer: string, color: string) => {
    const k = `${project}|${layer}`;
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(async () => { if (await send("/api/layouts", "PATCH", { project, layer, color })) forgetLayout(project); }, 600);
  };

  return (
    <>
      <header className="app">
        <Link href="/" className="back" aria-label="Back to layouts">‹</Link>
        <span className="brand title-ellipsis">Manage</span>
        <AccountMenu />
      </header>
      <main>
        <TopProgress active={res.refreshing && !!res.data} />
        <AdminTabs active="cables" />
        <LayoutUploader existing={layouts.map((l) => l.project).filter(Boolean)} onSaved={(project) => { forgetLayout(project); reload(); }} />
        <section className="list">
          {msg && <p role="alert" className="alert">{msg.text}</p>}
          <h2 className="h2">Saved layouts{res.data ? ` (${layouts.length})` : ""}</h2>
          {!res.data && !res.error && <><ListSkeleton rows={2} /><SlowNote show={res.slow} /></>}
          {!res.data && res.error && <ErrorState message={res.error} onRetry={reload} />}
          {res.data && layouts.length === 0 && <EmptyState title="No layouts yet" text="Choose a drawing above to add your first layout." />}
          {layouts.map((l) => {
            const mine = cables.filter((c) => c.project === l.project);
            const colors = layerColors(mine);
            return (
              <div key={l.key} className="item static">
                <b>{l.name}</b>
                <span className="meta">{l.lines} {l.lines === 1 ? "line" : "lines"} · {fmt(l.lengthM)} · zone {l.zone}</span>
                <span className="actions">
                  <Link className="btn sm" href={`/locate/${encodeURIComponent(l.key)}`}>Open</Link>
                  {l.project && <button className="btn sm" onClick={() => renameLayout(l.project)}>Rename</button>}
                  <button className="btn sm danger" onClick={() => deleteLayout(l.project, l.name)}>Delete</button>
                </span>
                <details className="sublist">
                  <summary>Colours and lines</summary>
                  {l.layers.map((x) => (
                    <div key={x.layer} className="layerhead">
                      <input type="color" defaultValue={colors.get(x.layer) ?? x.color} onChange={(e) => changeColor(l.project, x.layer, e.target.value)} aria-label={`Colour for ${x.layer || "other"}`} />
                      <b>{x.layer || "Other"}</b><span className="meta">{x.count} lines</span>
                    </div>
                  ))}
                  {mine.map((c) => (
                    <div key={c.id} className="cablerow lines">
                      <span className="swatch" style={{ background: c.color || colors.get(c.layer) }} />
                      <span>{c.name} <span className="meta">{fmt(c.lengthM)}</span></span>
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
