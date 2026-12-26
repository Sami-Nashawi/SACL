"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtCount, fmtLength } from "@/lib/format";
import { ConfirmDialog } from "@/components/Dialog";
import PlanPreview from "@/components/PlanPreview";
import { analyze, fileKey, pickFromFolder, type SourceFile } from "@/lib/drawing";
import { readDxf } from "@/lib/dxf";
import { autoGroupMode, groupLines, type GroupMode } from "@/lib/grouping";
import { partName } from "@/lib/order";
import { buildRows, type Meta, type Row } from "@/lib/upload-rows";
import { drawingsFromZip } from "@/lib/zip";
import { measure } from "@/lib/cable-types";
import { apiFetch, friendlyError } from "@/lib/api";
import { nearDuplicateColor } from "@/lib/colors";

const stem = (name: string) => name.replace(/\.(dwg|dxf)$/i, "");

// A big layout is thousands of lines, and writing them is slow. Save in small chunks,
// a few at a time, and say how far it got. The server skips lines already saved, so a
// chunk that landed after the browser stopped waiting is harmless to send again.
export const SAVE_CHUNK = 100;
export const SAVE_PARALLEL = 3;
const round3 = (v: number) => Math.round(v * 1000) / 1000; // mm precision is plenty, and the payload stays small

// Adds a layout from drawings. Choose a sheet together with the drawings it links to (DWG or DXF): they are matched by file name
// and placed where the sheet says, and anything still missing is listed. Then name each kind of line and save.
export default function LayoutUploader({ existing, onSaved }: { existing: string[]; onSaved: (project: string) => void | Promise<void> }) {
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [reading, setReading] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [groupPref, setGroupPref] = useState<"auto" | "file" | "layer">("auto");
  const [rows, setRows] = useState<Row[]>([]);
  const [meta, setMeta] = useState<Meta>({});
  const [layout, setLayout] = useState("");
  const [zone, setZone] = useState(40);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(""); // "Saving 1,500 of 6,015 lines…" while a big save runs
  const [selected, setSelected] = useState<number | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({}); // kinds with many lines stay collapsed until opened
  const [askMissing, setAskMissing] = useState(false); // in-app confirm for saving with linked drawings missing

  const analysis = useMemo(() => analyze(files), [files]);
  const multi = analysis.sources.length > 1;
  // Automatic grouping looks inside each drawing: utilities separated by layer inside an xref stay
  // separate kinds, while a drawing that is one utility stays one kind. See lib/grouping.ts.
  const groupBy: GroupMode = groupPref === "auto" ? autoGroupMode(analysis.lines) : groupPref;

  // Build the list of lines to review, one kind per group. Non-utility layers (road edges, text...)
  // start unticked so they are not saved as utilities by accident.
  useEffect(() => {
    const built = buildRows(groupLines(analysis.lines, groupBy));
    setMeta(built.meta); setRows(built.rows);
    setSelected(null); setOpen({});
    if (files.length) setLayout((cur) => cur || stem((analysis.files.find((f) => f.role === "sheet") ?? analysis.files[0]).name));
  }, [analysis, groupBy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reads one chosen file (DWG or DXF) into the common drawing shape.
  const readOne = async (f: File): Promise<SourceFile> => {
    if (/\.dwg$/i.test(f.name)) { const { readDwg } = await import("@/lib/dwg"); return { name: f.name, drawing: await readDwg(await f.arrayBuffer()) }; }
    const r = readDxf(await f.text());
    return { name: f.name, drawing: r.drawing, trimmedMB: r.trimmedMB };
  };
  const failure = (f: File, e: unknown) => /\.dwg$/i.test(f.name)
    ? `${f.name}: could not be opened here (${e instanceof Error ? e.message : "unknown reason"}). Save it as DXF (AutoCAD 2018 ASCII) and add that instead.`
    : `${f.name}: could not be read. Save it as ASCII DXF (AutoCAD 2018) and try again.`;
  const merge = (cur: SourceFile[], added: SourceFile[]) => [...cur.filter((c) => !added.some((a) => fileKey(a.name) === fileKey(c.name))), ...added]; // the same name replaces the old file

  const addFiles = async (list: File[]) => {
    if (!list.length) return;
    setMsg(null);
    const bad: string[] = [], added: SourceFile[] = [];
    // A ZIP (AutoCAD eTransmit package) is unpacked here: every drawing inside is read and
    // matched to the sheet by name, exactly as if the files had been chosen one by one.
    const expanded: File[] = [];
    for (const f of list) {
      if (!/\.zip$/i.test(f.name)) { expanded.push(f); continue; }
      setReading(`Opening ${f.name}…`);
      try {
        const entries = await drawingsFromZip(await f.arrayBuffer());
        if (!entries.length) bad.push(`${f.name}: no DWG or DXF drawings inside this ZIP.`);
        for (const e of entries) expanded.push(new File([e.data], e.name));
      } catch { bad.push(`${f.name}: could not open this ZIP.`); }
    }
    for (const f of expanded) {
      setReading(`Reading ${f.name}…${/\.dwg$/i.test(f.name) ? " A DWG can take several seconds, and the first one downloads a 10 MB reader." : ""}`);
      await new Promise((r) => setTimeout(r, 30)); // let the screen show the message before the heavy work starts
      try { added.push(await readOne(f)); } catch (e) { bad.push(failure(f, e)); }
    }
    setReading(""); setProblems(bad);
    if (expanded.length && !added.length && !bad.length) bad.push("No drawings could be read from those files.");
    setFiles((cur) => merge(cur, added));
  };

  // The sheet says which drawings it needs. A web page cannot open files by the paths stored in the sheet, so the person picks the
  // folder that holds them (subfolders included) and the app finds the right files by name, reading only those. Links inside links
  // are followed, round by round.
  const scanFolder = async (all: File[]) => {
    if (!all.length) return;
    setMsg(null);
    const bad: string[] = [];
    let current = files;
    let total = 0;
    for (let round = 0; round < 6; round++) {
      const need = analyze(current).missing.map((m) => m.wanted);
      const picks = pickFromFolder(all, need).filter((f) => !current.some((c) => fileKey(c.name) === fileKey(f.name)));
      if (!picks.length) break;
      const added: SourceFile[] = [];
      for (const f of picks) {
        setReading(`Reading ${f.name}… (${total + added.length + 1} found in the folder)${/\.dwg$/i.test(f.name) ? " A DWG can take several seconds." : ""}`);
        await new Promise((r) => setTimeout(r, 30));
        try { added.push(await readOne(f)); } catch (e) { bad.push(failure(f, e)); }
      }
      total += added.length;
      current = merge(current, added);
      if (!added.length) break;
    }
    setReading(""); setProblems(bad); setFiles(current);
    const left = analyze(current).missing.length;
    setMsg(total === 0
      ? { ok: false, text: `None of the linked drawings are in that folder (${fmtCount(all.length)} files looked at). Pick the folder that contains them, or a parent folder.` }
      : { ok: left === 0, text: left === 0 ? `Found and read all ${fmtCount(total)} linked drawings.` : `Found and read ${fmtCount(total)} linked drawings. ${fmtCount(left)} are still missing: they are not in that folder.` });
  };

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setMetaFor = (src: string, patch: Partial<Meta[string]>) => setMeta((m) => ({ ...m, [src]: { ...m[src], ...patch } }));
  // Rename a whole kind once ("Etisalat") and every part that was not renamed by hand follows it.
  const setLabel = (src: string, label: string) => {
    setMetaFor(src, { label });
    setRows((rs) => rs.map((r) => (r.src === src && !r.custom ? { ...r, name: partName(label, r.n, r.total) } : r)));
  };
  const chosen = rows.filter((r) => r.include);
  // Saving under a name that already exists merges into that layout (the server
  // skips exact duplicates). That is a legitimate choice — resuming a partial
  // save needs it — but it must never happen by accident, so it is called out.
  const existingMatch = existing.find((n) => n.trim().toLowerCase() === layout.trim().toLowerCase());
  const warningRef = useRef<HTMLParagraphElement>(null);
  const warnedFor = useRef("");
  // The sticky save bar sits over the bottom of the screen: when the warning first
  // appears, bring it to the middle so no line of it hides under the bar.
  useEffect(() => {
    if (existingMatch && warnedFor.current !== existingMatch) {
      warnedFor.current = existingMatch;
      warningRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    }
    if (!existingMatch) warnedFor.current = "";
  }, [existingMatch]);
  const looksWrong = chosen.some((r) => r.points.some(([e, n]) => e < 100000 || e > 900000 || n < 0 || n > 10000000));
  const srcs = Object.keys(meta);
  const count = (src: string) => rows.filter((r) => r.src === src).length;

  const save = async (confirmedMissing = false) => {
    // Hard stop against the classic mistake: saving a sheet whose linked drawings were never
    // added, which silently stores only the sheet's own few lines.
    if (analysis.missing.length > 0 && !confirmedMissing) { setAskMissing(true); return; }
    setBusy(true); setMsg(null);
    const total = chosen.length;
    const chunks: Row[][] = [];
    for (let at = 0; at < total; at += SAVE_CHUNK) chunks.push(chosen.slice(at, at + SAVE_CHUNK));
    const savedRows: Row[] = [];
    let failure = "";
    let next = 0;
    const showProgress = () => setProgress(total > SAVE_CHUNK ? `Saving ${fmtCount(savedRows.length)} of ${fmtCount(total)} lines…` : "");
    showProgress();
    // A few chunks at a time: each write is slow, so one at a time takes forever,
    // but a flood would swamp the database. On failure, chunks already running finish
    // (their lines count as saved) and no new ones start.
    const worker = async () => {
      while (!failure && next < chunks.length) {
        const chunk = chunks[next++];
        try {
          const res = await apiFetch("/api/cables", { method: "POST", headers: { "Content-Type": "application/json" }, timeoutMs: 120000,
            body: JSON.stringify({ project: layout, zone, cables: chunk.map((r) => ({ name: r.name, layer: meta[r.src].label, color: meta[r.src].color, points: r.points.map(([e, n]) => [round3(e), round3(n)]) })) }) });
          if (res.ok) { savedRows.push(...chunk); showProgress(); }
          else failure = failure || (((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Could not save.");
        } catch (e) { failure = failure || friendlyError(e); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(SAVE_PARALLEL, chunks.length) }, worker));
    setBusy(false); setProgress("");
    if (!failure) {
      setRows([]); setMeta({}); setFiles([]); setProblems([]);
      await onSaved(layout); // list refreshed first, then success — no stale cards under the message
      setMsg({ ok: true, text: `Saved ${fmtCount(total)} ${total === 1 ? "line" : "lines"} into "${layout}".` });
    } else if (savedRows.length) {
      // Part of the layout is in. Take those rows out of the list so pressing Save
      // again continues with the rest (re-sending them would be skipped anyway).
      const done = new Set(savedRows);
      setRows((rs) => rs.filter((r) => !done.has(r)));
      await onSaved(layout);
      setMsg({ ok: false, text: `Saved ${fmtCount(savedRows.length)} of ${fmtCount(total)} lines into "${layout}", then stopped: ${failure} Press Save again to continue with the remaining ${fmtCount(total - savedRows.length)} line${total - savedRows.length === 1 ? "" : "s"}.` });
    } else setMsg({ ok: false, text: failure });
  };

  const folderHint = (analysis.missing.find((m) => /[\\/]/.test(m.path))?.path ?? "").replace(/[\\/][^\\/]*$/, "");
  const strays = analysis.files.some((f) => f.role === "sheet") ? analysis.files.filter((f) => f.role === "standalone").map((f) => f.name) : [];
  const skipped = Object.entries(analysis.skipped).map(([k, v]) => `${fmtCount(v)} ${k.toLowerCase()}${v > 1 ? "s" : ""}`).join(", ");

  return (
    <section className="card form">
      <div className="stephead">
        <span className={`stepnum${files.length ? " done" : ""}`}>1</span>
        <h2 className="h2">Add a layout from drawings</h2>
      </div>
      <div className="dropzone">
        <p className="note">Choose the sheet (DWG or DXF), or a ZIP package (AutoCAD eTransmit) containing the sheet and its linked drawings. If drawings are missing, the app will tell you which ones it needs.</p>
        <label className={`btn primary${reading ? " busy" : ""}`}>{files.length ? "Add more files" : "Choose the sheet or drawings"}
          <input type="file" accept=".dxf,.dwg,.zip" multiple hidden disabled={!!reading} onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ""; addFiles(list); }} />
        </label>
        <p className="note">DWG · DXF · ZIP (eTransmit)</p>
      </div>
      {reading && <p className="note fade" role="status">{reading}</p>}
      {problems.map((t, i) => <p key={i} role="alert" className="alert">{t}</p>)}

      {files.length > 0 && (
        <div className="filelist">
          {analysis.files.map((f) => (
            <div key={f.name} className="filerow">
              <span><b>{f.name}</b><span className="meta">
                {f.role === "sheet" ? ` · sheet: links ${fmtCount(f.links)}, found ${fmtCount(f.found)}` : f.role === "linked" ? " · linked drawing" : " · drawing"}{` · ${fmtCount(f.lines)} ${f.lines === 1 ? "line" : "lines"}`}
              </span></span>
              <button type="button" className="btn sm" onClick={() => setFiles((cur) => cur.filter((c) => c.name !== f.name))}>Remove</button>
            </div>
          ))}
        </div>
      )}

      {analysis.missing.length > 0 && (
        <div className="banner warn missing">
          <b>This sheet needs {fmtCount(analysis.missing.length)} other drawing{analysis.missing.length > 1 ? "s" : ""} that {analysis.missing.length > 1 ? "are" : "is"} not in the files you chose.</b>{" "}
          Only the sheet's own lines are shown until you add them. A web page cannot open files on your computer by itself, so pick them here.
          {folderHint && <> The sheet expects them in: <code>{folderHint}</code></>}
          <div className="actions">
            <label className={`btn primary${reading ? " busy" : ""}`}>Pick the folder with them
              <input type="file" multiple hidden disabled={!!reading} {...({ webkitdirectory: "" } as object)} onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ""; scanFolder(list); }} />
            </label>
            <label className="btn">Choose the files
              <input type="file" accept=".dxf,.dwg,.zip" multiple hidden disabled={!!reading} onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ""; addFiles(list); }} />
            </label>
          </div>
          <p className="note">Folder picking works in Chrome and Edge on a computer. It also looks inside subfolders and reads only the files that are needed. Names to look for:</p>
          <ul>{analysis.missing.slice(0, 16).map((m) => <li key={m.name}>{m.wanted}</li>)}{analysis.missing.length > 16 && <li>and {fmtCount(analysis.missing.length - 16)} more</li>}</ul>
          <b>Warning:</b> saving now saves only the lines above — the utilities inside the missing drawings will NOT be in the layout.
        </div>
      )}
      {strays.length > 0 && <p className="note">Not linked from the sheet, so read on their own: {strays.join(", ")}.</p>}
      {files.length > 0 && analysis.lines.length === 0 && !reading && (
        <p className="alert">No lines found. The lines must be polylines or lines in a drawing (not only in links that are missing).</p>
      )}
      {analysis.trimmedMB > 1 && <p className="note">A large file: {analysis.trimmedMB.toFixed(0)} MB of layer tables was set aside to keep it fast.</p>}
      {skipped && <p className="banner warn">Skipped {skipped}: only lines and polylines can be read.</p>}
      {analysis.curved > 0 && <p className="banner warn">{fmtCount(analysis.curved)} polylines have curved parts. They are drawn as straight lines between their points.</p>}
      {analysis.symbolsIgnored > 0 && <p className="note">Ignored {fmtCount(analysis.symbolsIgnored)} tiny lines inside symbols (under 5 m): they are not utilities.</p>}

      {rows.length > 0 && (
        <div className="reviewwrap">
          <div className="stephead">
            <span className="stepnum">2</span>
            <h2 className="h2">Review the lines</h2>
            <span className="count">{fmtCount(chosen.length)} of {fmtCount(rows.length)} selected</span>
          </div>
          <div className="row">
            <label className="field">Layout name
              <input list="layout-names" value={layout} onChange={(e) => setLayout(e.target.value)} placeholder="e.g. Al Tallah Road" />
              <datalist id="layout-names">{existing.map((n) => <option key={n} value={n} />)}</datalist>
            </label>
            <label className="field">UTM zone
              <input type="number" inputMode="numeric" min={1} max={60} value={zone} onChange={(e) => setZone(+e.target.value || 40)} />
            </label>
          </div>
          {existingMatch && (
            <p ref={warningRef} className="banner warn existing-warning" role="alert">
              <b>“{existingMatch}” already exists.</b> Saving adds these lines into that layout: lines already saved there are skipped, nothing is deleted or overwritten.
              If this is meant to be a separate layout, change the name above first.
            </p>
          )}
          {multi && (
            <label className="field">Group lines by
              <select value={groupPref} onChange={(e) => setGroupPref(e.target.value as "auto" | GroupMode)}>
                <option value="auto">Auto (recommended): {groupBy === "layer" ? "layer inside each drawing" : "one kind per drawing"}</option>
                <option value="layer">Layer inside each drawing (utilities separated by layer)</option>
                <option value="file">Drawing: one kind per file (a utility with many separate lines)</option>
              </select>
            </label>
          )}
          <p className="note">{fmtCount(rows.length)} {rows.length === 1 ? "line" : "lines"} in {fmtCount(srcs.length)} {srcs.length === 1 ? "kind" : "kinds"}{(() => {
            const furniture = rows.filter((r) => !r.include).length;
            return furniture ? `, ${fmtCount(furniture)} unticked because their layer is not a utility (road edges, text and the like) — tick any you do want` : "";
          })()}.{srcs.some((s) => /\(Proposed\)$/i.test(meta[s].label)) ? " Proposed/future work is shown as its own kind (\"… (Proposed)\") so you can untick it with one box if you don't want it." : ""} Name each kind (for example "Etisalat") and pick its colour; its separate lines are numbered along the road and follow that name. Tap a line in the plan or a row to see which one it is, then untick or rename single parts. Tick or untick a whole kind with the box next to its colour.</p>
          {looksWrong && <p className="banner warn">Some coordinates do not look like UTM metres. Check the drawing's coordinate system before saving.</p>}
          <PlanPreview rows={rows} meta={meta} selected={selected} onSelect={setSelected} />
          {srcs.map((src) => (
            <div key={src} className="layergroup">
              <div className="layerhead">
                <input type="checkbox" checked={rows.filter((r) => r.src === src).every((r) => r.include)} onChange={(e) => setRows((rs) => rs.map((r) => (r.src === src ? { ...r, include: e.target.checked } : r)))} aria-label={`Include all of ${meta[src].label}`} />
                <input type="color" value={meta[src].color} onChange={(e) => setMetaFor(src, { color: e.target.value })} aria-label={`Colour for ${meta[src].label}`} />
                {meta[src].proposed && <span className="swatch proposed" style={{ background: meta[src].color }} title="Proposed work: dashed on the map" />}
                <input value={meta[src].label} onChange={(e) => setLabel(src, e.target.value)} aria-label={`Name for kind ${src}`} />
                <span className="meta">{fmtCount(count(src))}</span>
                {(() => { const near = nearDuplicateColor(meta[src].color, meta[src].label, srcs.filter((s) => s !== src).map((s) => ({ layer: meta[s].label, color: meta[s].color }))); return near ? <span className="note warn-note" role="status">Very close to {near.layer} — hard to tell apart on the map.</span> : null; })()}
                {count(src) > 8 && <button type="button" className="btn sm" onClick={() => setOpen((o) => ({ ...o, [src]: !o[src] }))}>{open[src] ? "Hide" : "Show"}</button>}
              </div>
              {(count(src) <= 8 || open[src]) && rows.map((r, i) => r.src !== src ? null : (
                <div key={i} className={`cablerow${selected === i ? " selected" : ""}`} onClick={() => setSelected(i)}>
                  <input type="checkbox" checked={r.include} aria-label={`Include ${r.name}`} onChange={(e) => update(i, { include: e.target.checked })} />
                  <input value={r.name} onChange={(e) => update(i, { name: e.target.value, custom: true })} onFocus={() => setSelected(i)} aria-label="Line name" />
                  <span className="meta">{fmtLength(measure(r.points).lengthM)}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="savebar">
            <span className="summary">
              <span className="stepnum sm">3</span>
              {layout.trim() ? `Into “${layout.trim()}”` : "Name the layout above"}{existingMatch ? " (already exists — lines merge in, duplicates skipped)" : ""} · {fmtCount(chosen.length)} selected
            </span>
            <button className={`btn primary${busy ? " busy" : ""}`} disabled={busy || !layout.trim() || !chosen.length || chosen.some((r) => !r.name.trim())} onClick={() => save()}>
              {busy ? progress || "Saving…" : `Save ${fmtCount(chosen.length)} line${chosen.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
      )}
      {askMissing && (
        <ConfirmDialog title="Linked drawings still missing" confirmLabel="Save anyway"
          onCancel={() => setAskMissing(false)}
          onConfirm={() => { setAskMissing(false); save(true); }}
          text={`${fmtCount(analysis.missing.length)} linked drawing${analysis.missing.length > 1 ? "s are" : " is"} still missing. Only ${fmtCount(chosen.length)} ${chosen.length === 1 ? "line" : "lines"} will be saved — the utilities inside the missing drawings will NOT be in this layout.`} />
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "banner ok" : "alert"}>{msg.text}</p>}
    </section>
  );
}
