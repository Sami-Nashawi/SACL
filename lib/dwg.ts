import type { Drawing, NBlock, NEntity } from "./drawing";

// Reads a DWG in the browser and turns it into the same common drawing shape as a DXF.
// The reader is LibreDWG compiled to WebAssembly. It is NOT part of the app bundle: it is a separate file in public/libredwg,
// fetched only when a DWG is chosen. If it is not there, only DWG is unavailable; nothing else is affected.
// Licence note: LibreDWG is GPL-3.0; see the README before deploying this publicly.
/* eslint-disable @typescript-eslint/no-explicit-any */
const pt = (p: any) => ({ x: Number(p?.x ?? 0), y: Number(p?.y ?? 0) });
const verts = (list: any[] | undefined) => (list ?? []).map((v) => ({ ...pt(v.point ?? v), bulge: Number(v.bulge ?? 0) }));

function normalize(e: any): NEntity | null {
  const layer = typeof e.layer === "string" ? e.layer : "0";
  switch (e.type) {
    case "LINE": return { type: "LINE", layer, vertices: [pt(e.startPoint), pt(e.endPoint)] };
    case "LWPOLYLINE": return { type: "LWPOLYLINE", layer, vertices: verts(e.vertices), shape: ((e.flag ?? 0) & 512) !== 0 }; // bit 512 = closed
    case "POLYLINE2D": case "POLYLINE3D": case "POLYLINE": return { type: "POLYLINE", layer, vertices: verts(e.vertices), shape: ((e.flag ?? 0) & 1) !== 0 };
    case "INSERT": return { type: "INSERT", layer, name: e.name, position: pt(e.insertionPoint), xScale: e.xScale ?? 1, yScale: e.yScale ?? 1, rotation: ((e.rotation ?? 0) * 180) / Math.PI }; // DWG angles are in radians
    case "ARC": case "CIRCLE": case "ELLIPSE": case "SPLINE": return { type: e.type, layer };
    default: return null; // text, hatches, solids, dimensions: not lines
  }
}
const list = (es: any[] | undefined) => (es ?? []).map(normalize).filter((x): x is NEntity => x !== null);

export function fromDwgDatabase(db: any): Drawing {
  const blocks: Record<string, NBlock> = {};
  for (const b of db?.tables?.BLOCK_RECORD?.entries ?? []) {
    if (!b?.name || /^\*(Model|Paper)_Space/i.test(b.name)) continue;
    // Block flags: 4 = external reference, 8 = external reference overlay. The path is not kept, so the name is used to match the file.
    blocks[b.name] = { entities: list(b.entities), position: pt(b.basePoint), xrefPath: ((b.flags ?? 0) & 12) !== 0 ? b.name : undefined };
  }
  return { entities: list(db?.entities), blocks };
}

const READER_URL = "/libredwg/dist/libredwg-web.js";
const WASM_DIR = "/libredwg/wasm";

// `loader` and `wasmDir` exist so tests can use the copy in node_modules instead of the browser files.
export async function readDwg(buf: ArrayBuffer, opts: { wasmDir?: string; loader?: () => Promise<any> } = {}): Promise<Drawing> {
  let mod: any;
  try {
    mod = opts.loader ? await opts.loader() : await import(/* webpackIgnore: true */ READER_URL);
  } catch {
    throw new Error("The DWG reader is not installed on this site (run npm install). Save the drawing as DXF and add that instead.");
  }
  const lib = await mod.LibreDwg.create(opts.wasmDir ?? WASM_DIR);
  const dwg = lib.dwg_read_data(buf, mod.Dwg_File_Type.DWG);
  if (!dwg) throw new Error("This DWG could not be opened. Save it as DXF (2018 ASCII) and try again.");
  try { return fromDwgDatabase(lib.convert(dwg)); } finally { lib.dwg_free(dwg); }
}
