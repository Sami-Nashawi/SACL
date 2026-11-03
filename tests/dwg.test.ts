import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromDwgDatabase, readDwg } from "@/lib/dwg";
import { analyze } from "@/lib/drawing";

describe("DWG reader is optional", () => {
  it("says so plainly, and does not crash, when the reader files are not there", async () => {
    await expect(readDwg(new ArrayBuffer(8), { loader: async () => { throw new Error("404"); } })).rejects.toThrow(/not installed on this site/);
  });
});

describe("DWG database to common drawing", () => {
  const db = {
    entities: [
      { type: "LWPOLYLINE", layer: "A", flag: 4, vertices: [{ x: 0, y: 0, bulge: 0 }, { x: 10, y: 0, bulge: 0.5 }] },
      { type: "LWPOLYLINE", layer: "B", flag: 512 | 4, vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] },
      { type: "LINE", layer: "C", startPoint: { x: 1, y: 2, z: 0 }, endPoint: { x: 3, y: 4, z: 0 } },
      { type: "INSERT", layer: "D", name: "BLK", insertionPoint: { x: 100, y: 200, z: 0 }, xScale: 2, yScale: 2, rotation: Math.PI / 2 },
      { type: "ARC", layer: "E" }, { type: "TEXT", layer: "F" }, { type: "HATCH", layer: "G" },
    ],
    tables: { BLOCK_RECORD: { entries: [
      { name: "*Model_Space", entities: [{ type: "LINE", layer: "X", startPoint: {}, endPoint: {} }] },
      { name: "BLK", flags: 64, basePoint: { x: 0, y: 0 }, entities: [{ type: "LINE", layer: "0", startPoint: { x: 0, y: 0 }, endPoint: { x: 10, y: 0 } }] },
      { name: "XREF-IRR", flags: 4 + 32 + 64, basePoint: { x: 0, y: 0 }, entities: [] },
    ] } },
  };
  const d = fromDwgDatabase(db);
  it("keeps lines, polylines and references, and notes arcs; drops text and hatches", () => {
    expect(d.entities.map((e) => e.type)).toEqual(["LWPOLYLINE", "LWPOLYLINE", "LINE", "INSERT", "ARC"]);
  });
  it("closed polylines use bit 512 only (4 and 16 are other flags)", () => {
    expect(d.entities[0].shape).toBe(false); expect(d.entities[1].shape).toBe(true);
  });
  it("turns radians into degrees for references", () => { expect(d.entities[3].rotation).toBeCloseTo(90, 9); });
  it("marks external references from the block flags and leaves out the model space", () => {
    expect(Object.keys(d.blocks).sort()).toEqual(["BLK", "XREF-IRR"]);
    expect(d.blocks["XREF-IRR"].xrefPath).toBeTruthy(); expect(d.blocks["BLK"].xrefPath).toBeUndefined();
  });
  it("is read the same way as a DXF: block lines moved and turned", () => {
    const r = analyze([{ name: "x.dwg", drawing: d }]);
    const fromBlock = r.lines.find((l) => l.layer === "D")!;
    expect(fromBlock.pts[1].e).toBeCloseTo(100, 6); expect(fromBlock.pts[1].n).toBeCloseTo(220, 6); // 10 long, x2, turned 90 degrees, placed at (100, 200)
    expect(r.missing.map((m) => m.name)).toEqual(["XREF-IRR"]);
  });
});

// The real thing: only runs when a DWG is available (set SACL_TEST_DWG to its path).
const REAL = process.env.SACL_TEST_DWG ?? "";
const PKG = "@mlightcad/libredwg-web"; // a variable, so building the app never needs this optional package
describe.skipIf(!REAL || !existsSync(REAL))("a real DWG file", () => {
  it("is read in the browser-style loader: the Etisalat duct polylines come out on the right layers", async () => {
    const buf = readFileSync(REAL);
    const t = performance.now();
    const drawing = await readDwg(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, { wasmDir: "node_modules/@mlightcad/libredwg-web/wasm", loader: () => import(/* @vite-ignore */ PKG) });
    const a = analyze([{ name: "ETISALAT.dwg", drawing }]);
    const duct = a.lines.filter((l) => l.layer === "EX_ETC_DUCT" || l.layer === "etisalat DUCT");
    console.log(`DWG read+analysed in ${Math.round(performance.now() - t)} ms: ${a.lines.length} lines (${duct.length} duct), ${a.symbolsIgnored} symbol lines ignored, ${a.fromBlocks} kept from blocks`);
    expect(duct).toHaveLength(23);
    expect(duct.every((l) => l.pts.every((p) => p.e > 300000 && p.e < 420000 && p.n > 2.7e6 && p.n < 2.9e6))).toBe(true);
    expect(a.lines.length).toBeLessThan(200); // the 5000+ symbols (manholes, references) must not flood the list
  }, 90000);
});
