import type { Line, Pt } from "./engine";

// A drawing in one common shape, whether it came from a DXF or a DWG. The reading code below only knows this shape.
export type NEntity = { type: string; layer?: string; vertices?: { x: number; y: number; bulge?: number }[]; shape?: boolean; name?: string; position?: { x: number; y: number }; xScale?: number; yScale?: number; rotation?: number };
export type NBlock = { entities?: NEntity[]; position?: { x: number; y: number }; xrefPath?: string };
export type Drawing = { entities: NEntity[]; blocks: Record<string, NBlock> };
export type SourceFile = { name: string; drawing: Drawing; trimmedMB?: number };
export type SourceLine = Line & { source: string };

export type Analysis = {
  lines: SourceLine[];
  sources: string[];                                             // the drawings the lines came from (short names), in order
  files: { name: string; role: "sheet" | "linked" | "standalone"; links: number; found: number; lines: number }[];
  missing: { name: string; wanted: string; path: string }[];      // linked drawings that were not among the files given (path = where the sheet says they are)
  skipped: Record<string, number>;                               // ARC, SPLINE, CIRCLE ...: not read as lines
  curved: number;                                                // polylines with arc segments, read as straight lines between their vertices
  fromBlocks: number;                                            // lines found inside block references
  symbolsIgnored: number;                                        // tiny lines inside blocks (symbols, arrows): not utilities
  trimmedMB: number;
};

// Cap per source, not overall: one huge bound source (a road or planning xref can hold 150-250k
// line entities) must not fill the whole budget before the utility sources after it are read.
const MAX_LINES_PER_SOURCE = 20000, MAX_DEPTH = 5;
const MIN_BLOCK_LINE_M = 5; // a line inside a block shorter than this is a symbol (manhole, arrow, tick), not a utility
const LINEAR = new Set(["LINE", "LWPOLYLINE", "POLYLINE"]);
const UNREADABLE = new Set(["ARC", "CIRCLE", "ELLIPSE", "SPLINE"]);

const baseName = (s: string) => s.replace(/^.*[\\/]/, "").trim();
// Files are matched by name, ignoring folders, capitals and the .dwg / .dxf ending.
export const fileKey = (s: string) => baseName(s).replace(/\.(dwg|dxf)$/i, "").trim().toLowerCase();

// "XREF-CDM-E611-EXI-WA-SE_CD0.dwg" -> "WA-SE": drop the job and status codes that are the same on every file.
export function shortSource(file: string): string {
  const s = baseName(file).replace(/\.(dwg|dxf)$/i, "").replace(/^\d+\.\s*/, "").replace(/^xref[_\- ]*/i, "");
  const kept = s.split("-").filter((t) => !/^(CDM|EXI|EX|PRO|E\d+|[A-Z]\d{3})$/i.test(t)).map((t) => t.replace(/_(CD|NFD|FD|T)\d*$/i, "")).filter(Boolean);
  return (kept.join("-") || s).trim();
}

const lengthOf = (pts: Pt[]) => { let m = 0; for (let i = 1; i < pts.length; i++) m += Math.hypot(pts[i].e - pts[i - 1].e, pts[i].n - pts[i - 1].n); return m; };

// Reads every drawing given and joins them up. A drawing that links others (a sheet with external references) pulls in the
// matching files, placed where the reference says. Files are matched by name. Whatever is still missing is listed.
// Lines inside normal blocks are read too, moved, scaled and rotated as the reference says.
export function analyze(files: SourceFile[]): Analysis {
  const byKey = new Map<string, SourceFile>(files.map((f) => [fileKey(f.name), f]));
  // AutoCAD "Bind" (not "Insert") copies the xref's entities into the sheet as a block definition
  // but keeps the external path on it. Entities present = bound = the lines are in this file;
  // only an xref block with no entities is really external/missing.
  const isBound = (b: NBlock) => !!b.xrefPath && (b.entities?.length ?? 0) > 0;
  const xrefsOf = (f: SourceFile) => Object.entries(f.drawing.blocks).filter(([, b]) => b.xrefPath && !isBound(b))
    .map(([name, b]) => ({ name, path: b.xrefPath as string, file: byKey.get(fileKey(b.xrefPath as string)) ?? byKey.get(fileKey(name)) }));

  // A file that another file links to is read through that file, in place; the rest are read on their own.
  const used = new Set<SourceFile>();
  for (const f of files) for (const x of xrefsOf(f)) if (x.file && x.file !== f) used.add(x.file);
  let roots = files.filter((f) => !used.has(f));
  if (!roots.length) roots = files;

  const found: { layer: string; source: string; pts: Pt[] }[] = [];
  const skipped: Record<string, number> = {};
  const missing = new Map<string, { name: string; wanted: string; path: string }>();
  let curved = 0, fromBlocks = 0, symbolsIgnored = 0;

  const perSourceCount = new Map<string, number>();
  type Ctx = { file: SourceFile; source: string; inBlock: boolean; chain: SourceFile[]; blocks: string[] };
  const walk = (entities: NEntity[], tf: (p: Pt) => Pt, depth: number, inherited: string, ctx: Ctx) => {
    for (const en of entities) {
      const layer = en.layer && en.layer !== "0" ? en.layer : inherited; // layer 0 inside a block takes the layer of its reference
      if (LINEAR.has(en.type)) {
        if (!en.vertices || en.vertices.length < 2) continue;
        if ((perSourceCount.get(ctx.source) ?? 0) >= MAX_LINES_PER_SOURCE) continue; // this source is full; later sources still read
        const pts = en.vertices.map((v) => tf({ e: v.x, n: v.y }));
        if (en.shape && pts.length > 2) pts.push(pts[0]); // closed polyline: join the end back to the start
        if (ctx.inBlock && lengthOf(pts) < MIN_BLOCK_LINE_M) { symbolsIgnored++; continue; }
        if (en.vertices.some((v) => v.bulge)) curved++;
        found.push({ layer: layer || "0", source: ctx.source, pts });
        perSourceCount.set(ctx.source, (perSourceCount.get(ctx.source) ?? 0) + 1);
        if (ctx.inBlock) fromBlocks++;
      } else if (en.type === "INSERT" && en.name) {
        const block = ctx.file.drawing.blocks[en.name];
        if (!block) continue;
        const sx = en.xScale ?? 1, sy = en.yScale ?? 1, rad = ((en.rotation ?? 0) * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
        const bx = block.position?.x ?? 0, by = block.position?.y ?? 0, ox = en.position?.x ?? 0, oy = en.position?.y ?? 0;
        const place = (p: Pt): Pt => { const x = (p.e - bx) * sx, y = (p.n - by) * sy; return tf({ e: ox + x * c - y * s, n: oy + x * s + y * c }); };
        const blockKey = `${ctx.file.name}\n${en.name}`;
        if (isBound(block)) {
          // Bound xref: its entities are in this file, so read them in place as their own source.
          // Real lines, not symbols (no short-line filter at this level; nested blocks still get it).
          if (ctx.blocks.includes(blockKey) || depth >= MAX_DEPTH) continue; // bound blocks must not loop
          walk(block.entities ?? [], place, depth + 1, layer || "0", { ...ctx, source: shortSource(en.name), inBlock: false, blocks: [...ctx.blocks, blockKey] });
        } else if (block.xrefPath) {
          const target = byKey.get(fileKey(block.xrefPath)) ?? byKey.get(fileKey(en.name));
          if (!target) { missing.set(en.name, { name: en.name, wanted: baseName(block.xrefPath) || en.name, path: block.xrefPath }); continue; }
          if (ctx.chain.includes(target) || depth >= MAX_DEPTH) continue; // never read a file inside itself
          walk(target.drawing.entities, place, depth + 1, layer || "0", { file: target, source: shortSource(target.name), inBlock: false, chain: [...ctx.chain, target], blocks: ctx.blocks });
        } else if (!en.name.startsWith("*") && depth < MAX_DEPTH && !ctx.blocks.includes(blockKey)) { // anonymous blocks are dimensions and hatches
          walk(block.entities ?? [], place, depth + 1, layer || "0", { ...ctx, inBlock: true, blocks: [...ctx.blocks, blockKey] });
        }
      } else if (UNREADABLE.has(en.type)) {
        skipped[en.type] = (skipped[en.type] ?? 0) + 1;
      }
    }
  };
  for (const root of roots) walk(root.drawing.entities, (p) => p, 0, "0", { file: root, source: shortSource(root.name), inBlock: false, chain: [root], blocks: [] });
  for (const f of files) for (const x of xrefsOf(f)) if (!x.file && !missing.has(x.name)) missing.set(x.name, { name: x.name, wanted: baseName(x.path) || x.name, path: x.path });

  // Names: "LAYER 1", "LAYER 2" ... when a layer has several lines, or just the layer name when it has one.
  const total: Record<string, number> = {};
  for (const f of found) total[f.layer] = (total[f.layer] ?? 0) + 1;
  const seen: Record<string, number> = {};
  const lines = found.map((f): SourceLine => {
    seen[f.layer] = (seen[f.layer] ?? 0) + 1;
    return { name: total[f.layer] > 1 ? `${f.layer} ${seen[f.layer]}` : f.layer, layer: f.layer, source: f.source, pts: f.pts };
  });
  const perSource = new Map<string, number>();
  for (const l of lines) perSource.set(l.source, (perSource.get(l.source) ?? 0) + 1);
  return {
    lines, sources: [...perSource.keys()], missing: [...missing.values()], skipped, curved, fromBlocks, symbolsIgnored,
    trimmedMB: files.reduce((s, f) => s + (f.trimmedMB ?? 0), 0),
    files: files.map((f) => {
      const links = xrefsOf(f);
      return { name: f.name, role: used.has(f) ? "linked" : links.length ? "sheet" : "standalone", links: links.length, found: links.filter((x) => x.file).length, lines: perSource.get(shortSource(f.name)) ?? 0 };
    }),
  };
}

// From all the files in a chosen folder (and its subfolders), pick the ones the sheet is waiting for, matched by name.
// If a name appears more than once, the newest wins, and a DXF wins over a DWG of the same age (it opens faster).
export function pickFromFolder<T extends { name: string; lastModified?: number }>(files: T[], wanted: string[]): T[] {
  const byKey = new Map<string, T[]>();
  for (const f of files) {
    if (!/\.(dwg|dxf)$/i.test(f.name)) continue;
    const k = fileKey(f.name);
    byKey.set(k, [...(byKey.get(k) ?? []), f]);
  }
  const isDxf = (f: T) => (/\.dxf$/i.test(f.name) ? 1 : 0);
  const out = new Set<T>();
  for (const w of wanted) {
    const best = [...(byKey.get(fileKey(w)) ?? [])].sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0) || isDxf(b) - isDxf(a))[0];
    if (best) out.add(best);
  }
  return [...out];
}
