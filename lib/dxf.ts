import DxfParser from "dxf-parser";
import type { Line } from "./engine";
import { analyze, type Drawing, type NBlock, type NEntity } from "./drawing";

// Big drawings are mostly tables of layers and linetypes (one sheet layout here was 25 MB with 0.03 MB of drawing).
// Only the header, blocks and entities matter for finding lines, so the rest is set aside before parsing.
export function trimDxf(text: string): string {
  if (text.length < 2_000_000) return text;
  const re = /^[ \t]*0[ \t]*\r?\n[ \t]*SECTION[ \t]*\r?\n[ \t]*2[ \t]*\r?\n[ \t]*([A-Z]+)[ \t]*\r?\n/gm;
  const marks: { name: string; at: number }[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) marks.push({ name: m[1], at: m.index });
  if (!marks.length) return text;
  let out = "";
  marks.forEach((k, i) => { if (k.name === "HEADER" || k.name === "BLOCKS" || k.name === "ENTITIES") out += text.slice(k.at, marks[i + 1]?.at ?? text.length); });
  return out + "  0\nEOF\n";
}

// "01.Xref_Utilities Duct- Submission$0$1-Etisalat Future Duct" -> "Etisalat Future Duct": drop the external-drawing prefix.
export function cleanLayer(layer: string): string {
  const tail = layer.split("|").pop() ?? layer;
  const afterBind = tail.includes("$") ? tail.split("$").pop() ?? tail : tail;
  return afterBind.replace(/^\d+-/, "").trim().replace(/[\s-]+$/, "") || layer;
}

// Reads a DXF into the common drawing shape.
export function readDxf(text: string): { drawing: Drawing; trimmedMB: number } {
  const trimmed = trimDxf(text);
  const dxf = new DxfParser().parseSync(trimmed);
  return { drawing: { entities: (dxf?.entities ?? []) as NEntity[], blocks: (dxf?.blocks ?? {}) as Record<string, NBlock> }, trimmedMB: (text.length - trimmed.length) / 1e6 };
}

export type DxfReport = {
  lines: Line[];
  xrefs: string[];                    // external drawings this file links to but does not contain
  skipped: Record<string, number>;    // things we cannot read as lines: ARC, SPLINE, CIRCLE ...
  curved: number;                     // polylines with arc segments, read as straight lines between their vertices
  fromBlocks: number;                 // lines found inside block references (bound or inserted drawings)
  trimmedMB: number;                  // how much of a very large file was set aside before reading
};

// One DXF on its own. (The upload screen reads several files together with analyze() in drawing.ts.)
export function inspectDxf(text: string): DxfReport {
  const { drawing, trimmedMB } = readDxf(text);
  const a = analyze([{ name: "drawing.dxf", drawing, trimmedMB }]);
  return { lines: a.lines, xrefs: a.missing.map((m) => m.name), skipped: a.skipped, curved: a.curved, fromBlocks: a.fromBlocks, trimmedMB: a.trimmedMB };
}

export const parseDxf = (text: string): Line[] => inspectDxf(text).lines;
