// Drawings that are not simple: lines inside block references, external references, curves, and very large files.
import { describe, expect, it } from "vitest";
import { cleanLayer, inspectDxf, trimDxf } from "@/lib/dxf";

const pair = (code: number, value: string | number) => `${String(code).padStart(3)}\n${value}\n`;
const header = pair(0, "SECTION") + pair(2, "HEADER") + pair(9, "$ACADVER") + pair(1, "AC1027") + pair(0, "ENDSEC");
const line = (layer: string, x1: number, y1: number, x2: number, y2: number) =>
  pair(0, "LINE") + pair(8, layer) + pair(10, x1) + pair(20, y1) + pair(30, 0) + pair(11, x2) + pair(21, y2) + pair(31, 0);
const block = (name: string, body: string, xref = "") =>
  pair(0, "BLOCK") + pair(8, "0") + pair(2, name) + pair(70, xref ? 4 : 0) + pair(10, 0) + pair(20, 0) + pair(30, 0) + pair(3, name) + (xref ? pair(1, xref) : "") + body + pair(0, "ENDBLK") + pair(8, "0");
const insert = (name: string, layer: string, x: number, y: number, o: { sx?: number; rot?: number } = {}) =>
  pair(0, "INSERT") + pair(8, layer) + pair(2, name) + pair(10, x) + pair(20, y) + pair(30, 0) + (o.sx ? pair(41, o.sx) + pair(42, o.sx) + pair(43, o.sx) : "") + (o.rot ? pair(50, o.rot) : "");
const dxf = (blocks: string, entities: string, tables = "") =>
  header + tables + pair(0, "SECTION") + pair(2, "BLOCKS") + blocks + pair(0, "ENDSEC") + pair(0, "SECTION") + pair(2, "ENTITIES") + entities + pair(0, "ENDSEC") + pair(0, "EOF");

describe("lines inside block references", () => {
  it("moves, scales and rotates them as the reference says, and inherits the reference's layer from layer 0", () => {
    const r = inspectDxf(dxf(block("PIPE", line("0", 0, 0, 10, 0)), insert("PIPE", "IRR", 1000, 2000, { sx: 2, rot: 90 })));
    expect(r.lines).toHaveLength(1); expect(r.fromBlocks).toBe(1);
    const [a, b] = r.lines[0].pts;
    expect(a.e).toBeCloseTo(1000, 6); expect(a.n).toBeCloseTo(2000, 6);
    expect(b.e).toBeCloseTo(1000, 6); expect(b.n).toBeCloseTo(2020, 6); // (10,0) x2 = (20,0), turned 90 degrees = (0,20)
    expect(r.lines[0].layer).toBe("IRR");
  });
  it("keeps the block's own layer when it has one", () => {
    expect(inspectDxf(dxf(block("PIPE", line("PW", 0, 0, 5, 0)), insert("PIPE", "IRR", 0, 0))).lines[0].layer).toBe("PW");
  });
  it("reads blocks inside blocks, and stops instead of looping forever on a block that contains itself", () => {
    const nested = inspectDxf(dxf(block("INNER", line("0", 0, 0, 10, 0)) + block("OUTER", insert("INNER", "0", 10, 0)), insert("OUTER", "ETC", 100, 100)));
    expect(nested.lines[0].pts[0].e).toBeCloseTo(110, 6);
    const loop = inspectDxf(dxf(block("A", insert("A", "0", 1, 1) + line("0", 0, 0, 10, 0)), insert("A", "X", 0, 0)));
    expect(loop.lines.length).toBeGreaterThan(0); expect(loop.lines.length).toBeLessThan(20);
  });
  it("ignores anonymous blocks (dimensions and hatches), which would add clutter", () => {
    expect(inspectDxf(dxf(block("*D1", line("0", 0, 0, 1, 0)), insert("*D1", "DIM", 0, 0))).lines).toHaveLength(0);
  });
});

describe("external references (xrefs)", () => {
  const withXref = dxf(block("XREF-IRR", "", "..\\Downloads\\IRR.dwg") + block("PIPE", line("0", 0, 0, 5, 0)), insert("XREF-IRR", "0", 0, 0) + insert("PIPE", "PW", 0, 0) + line("RD", 0, 0, 9, 9));
  it("reports them by name, because their lines are not in the file", () => {
    const r = inspectDxf(withXref);
    expect(r.xrefs).toEqual(["XREF-IRR"]);
    expect(r.lines.map((l) => l.layer).sort()).toEqual(["PW", "RD"]); // the rest of the drawing is still read
  });
});

describe("things that cannot be read as straight lines", () => {
  it("counts arcs and circles as skipped, and polylines with curved parts as curved", () => {
    const arc = pair(0, "ARC") + pair(8, "RD") + pair(10, 0) + pair(20, 0) + pair(40, 5) + pair(50, 0) + pair(51, 90);
    const curved = pair(0, "LWPOLYLINE") + pair(8, "RD") + pair(90, 3) + pair(70, 0) + pair(10, 0) + pair(20, 0) + pair(42, 0.5) + pair(10, 10) + pair(20, 0) + pair(10, 20) + pair(20, 5);
    const r = inspectDxf(dxf("", arc + curved + line("PW", 0, 0, 1, 1)));
    expect(r.skipped.ARC).toBe(1); expect(r.curved).toBe(1); expect(r.lines).toHaveLength(2);
  });
});

describe("very large files", () => {
  it("sets aside the layer and linetype tables, keeps every line, and is fast", () => {
    let tables = pair(0, "SECTION") + pair(2, "TABLES") + pair(0, "TABLE") + pair(2, "LAYER");
    for (let i = 0; i < 26000; i++) tables += pair(0, "LAYER") + pair(2, `XREF-LONG-DRAWING-NAME-${i}|SOME$0$LAYER-NAME-${i}`) + pair(70, 0) + pair(62, 7) + pair(6, "Continuous");
    tables += pair(0, "ENDTAB") + pair(0, "ENDSEC");
    const text = dxf("", line("IRR", 0, 0, 10, 0) + line("IRR", 20, 0, 30, 0), tables);
    expect(text.length).toBeGreaterThan(2_000_000);
    const t = performance.now(); const r = inspectDxf(text);
    expect(r.lines).toHaveLength(2); expect(r.trimmedMB).toBeGreaterThan(1.5); expect(performance.now() - t).toBeLessThan(1500);
    expect(trimDxf(text).length).toBeLessThan(10_000);
  });
  it("leaves small files untouched", () => { const t = dxf("", line("A", 0, 0, 1, 1)); expect(trimDxf(t)).toBe(t); });
});

describe("cleanLayer: names from external drawings", () => {
  it("drops the external-drawing prefix", () => {
    expect(cleanLayer("01.Xref_Combined Utilities Duct- Submission$0$1-Etisalat Future Duct")).toBe("Etisalat Future Duct");
    expect(cleanLayer("XREF-CDM-E611-EXI-IRR_CD0|XREF-CDM-611$0$Irrigation_600")).toBe("Irrigation_600");
    expect(cleanLayer("EX_ETC_DUCT")).toBe("EX_ETC_DUCT");
    expect(cleanLayer("$0$")).toBe("$0$"); // nothing left: keep the original rather than an empty name
  });
});
