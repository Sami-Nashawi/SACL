// A sheet that links other drawings (xrefs): the lines live in the linked files, so the app joins the files up by name.
import { describe, expect, it } from "vitest";
import { readDxf } from "@/lib/dxf";
import { analyze, fileKey, pickFromFolder, shortSource, type SourceFile } from "@/lib/drawing";

const pair = (code: number, value: string | number) => `${String(code).padStart(3)}\n${value}\n`;
const poly = (layer: string, pts: [number, number][]) =>
  pair(0, "LWPOLYLINE") + pair(8, layer) + pair(90, pts.length) + pair(70, 0) + pts.map(([x, y]) => pair(10, x) + pair(20, y)).join("");
const block = (name: string, body: string, xref = "") =>
  pair(0, "BLOCK") + pair(8, "0") + pair(2, name) + pair(70, xref ? 4 : 0) + pair(10, 0) + pair(20, 0) + pair(30, 0) + pair(3, name) + (xref ? pair(1, xref) : "") + body + pair(0, "ENDBLK") + pair(8, "0");
const insert = (name: string, layer: string, x: number, y: number, rot = 0) =>
  pair(0, "INSERT") + pair(8, layer) + pair(2, name) + pair(10, x) + pair(20, y) + pair(30, 0) + (rot ? pair(50, rot) : "");
const dxf = (blocks: string, entities: string) =>
  pair(0, "SECTION") + pair(2, "BLOCKS") + blocks + pair(0, "ENDSEC") + pair(0, "SECTION") + pair(2, "ENTITIES") + entities + pair(0, "ENDSEC") + pair(0, "EOF");
const file = (name: string, text: string): SourceFile => ({ name, drawing: readDxf(text).drawing });

const IRR = "XREF-CDM-E611-EXI-IRR_CD0", ET = "XREF-CDM-E611-EXI-ET_CD0";
const sheet = (at: { x: number; y: number; rot?: number } = { x: 0, y: 0 }) => file("C057_SHEET.dxf", dxf(
  block(IRR, "", `..\\200 UTILITIES\\${IRR}.dwg`) + block(ET, "", `..\\200 UTILITIES\\${ET}.dwg`),
  insert(IRR, "0", at.x, at.y, at.rot) + insert(ET, "0", at.x, at.y, at.rot) + poly("RD_EDGE", [[0, 0], [50, 0]])));
const irrFile = () => file(`${IRR}.dxf`, dxf("", poly("PIPE", [[0, 0], [100, 0]]) + poly("PIPE", [[200, 0], [300, 0]]) + poly("PIPE", [[400, 0], [500, 0]])));
const etFile = () => file(`${ET}.dxf`, dxf("", ["a", "b", "c", "d", "e", "f"].map((_, i) => poly("ET-DUCT", [[i * 100, 50], [i * 100 + 60, 50]])).join("")));

describe("sheet with linked files", () => {
  it("joins the sheet and its linked files by name, with each line knowing which file it came from", () => {
    const a = analyze([sheet(), irrFile(), etFile()]);
    expect(a.lines).toHaveLength(1 + 3 + 6);
    expect(a.missing).toEqual([]);
    expect(a.sources.sort()).toEqual(["C057_SHEET", "ET", "IRR"]);
    expect(a.lines.filter((l) => l.source === "ET")).toHaveLength(6); // one utility, six separate lines
    expect(a.files.map((f) => f.role)).toEqual(["sheet", "linked", "linked"]);
    expect(a.files[0]).toMatchObject({ links: 2, found: 2 });
  });
  it("does not read a linked file twice (once on its own, once through the sheet)", () => {
    expect(analyze([sheet(), irrFile()]).lines.filter((l) => l.source === "IRR")).toHaveLength(3);
  });
  it("lists the linked files that are still missing, by the file name to look for", () => {
    const a = analyze([sheet(), irrFile()]);
    expect(a.missing).toEqual([{ name: ET, wanted: `${ET}.dwg`, path: `..\\200 UTILITIES\\${ET}.dwg` }]);
    expect(a.files[0]).toMatchObject({ links: 2, found: 1 });
  });
  it("places the linked drawing where the sheet says: moved and turned", () => {
    const a = analyze([sheet({ x: 1000, y: 2000, rot: 90 }), irrFile()]);
    const first = a.lines.find((l) => l.source === "IRR")!;
    expect(first.pts[0].e).toBeCloseTo(1000, 6); expect(first.pts[0].n).toBeCloseTo(2000, 6);
    expect(first.pts[1].e).toBeCloseTo(1000, 6); expect(first.pts[1].n).toBeCloseTo(2100, 6); // (100,0) turned 90 degrees
  });
  it("matches names ignoring folders, capitals and the .dwg / .dxf ending", () => {
    const f = { ...irrFile(), name: `${IRR.toLowerCase()}.DXF` };
    expect(analyze([sheet(), f]).missing.map((m) => m.name)).toEqual([ET]);
    expect(fileKey("C:\\a\\b\\My File.DWG")).toBe("my file");
  });
  it("a linked file on its own (no sheet) is simply read", () => {
    const a = analyze([irrFile()]);
    expect(a.lines).toHaveLength(3); expect(a.files[0].role).toBe("standalone");
  });
  it("layer 0 in a linked file takes the layer of the reference", () => {
    const f = file(`${IRR}.dxf`, dxf("", poly("0", [[0, 0], [100, 0]])));
    const s = file("S.dxf", dxf(block(IRR, "", `x\\${IRR}.dwg`), insert(IRR, "WATER", 0, 0)));
    expect(analyze([s, f]).lines[0].layer).toBe("WATER");
  });
});

describe("bound xrefs (AutoCAD Bind, not Insert)", () => {
  it("reads a bound xref block's entities in place and does not report it missing or linked", () => {
    // Bind copies the entities into the sheet but keeps the external path on the block definition.
    const s = file("C057_SHEET.dxf", dxf(
      block(ET, poly("ET-DUCT", [[0, 0], [60, 0]]) + poly("ET-DUCT", [[0, 50], [2, 50]]), `..\\200 UTILITIES\\${ET}.dwg`),
      insert(ET, "0", 1000, 2000) + poly("RD_EDGE", [[0, 0], [50, 0]])));
    const a = analyze([s]);
    expect(a.missing).toEqual([]);
    expect(a.files[0]).toMatchObject({ links: 0, found: 0 });
    expect(a.lines.filter((l) => l.source === "ET")).toHaveLength(2); // even the 2 m line: bound lines are real, not symbols
    expect(a.lines.find((l) => l.source === "ET")!.pts[0]).toEqual({ e: 1000, n: 2000 }); // placed where the reference says
  });
  it("an xref block with no entities is still external and reported missing", () => {
    const a = analyze([sheet()]);
    expect(a.missing.map((m) => m.name).sort()).toEqual([ET, IRR].sort());
    expect(a.files[0]).toMatchObject({ links: 2, found: 0 });
  });
  it("a bound block that contains itself does not loop", () => {
    const s = file("S.dxf", dxf(block(ET, insert(ET, "0", 1, 1) + poly("ET-DUCT", [[0, 0], [60, 0]]), `x\\${ET}.dwg`), insert(ET, "0", 0, 0)));
    const a = analyze([s]);
    expect(a.lines).toHaveLength(1); expect(a.missing).toEqual([]);
  });
  it("one huge bound source cannot starve the utility sources after it", () => {
    const lineEnt = (layer: string, i: number) => ({ type: "LINE", layer, vertices: [{ x: i * 20, y: 0 }, { x: i * 20 + 10, y: 0 }] });
    const huge: SourceFile = { name: "SHEET.dxf", drawing: {
      entities: [
        { type: "INSERT", name: "ROAD", layer: "0", position: { x: 0, y: 0 } },
        { type: "INSERT", name: ET, layer: "0", position: { x: 0, y: 0 } },
      ],
      blocks: {
        ROAD: { xrefPath: "ROAD.dwg", entities: Array.from({ length: 20005 }, (_, i) => lineEnt("RD", i)) },
        [ET]: { xrefPath: `x\\${ET}.dwg`, entities: [lineEnt("ET-DUCT", 0), lineEnt("ET-DUCT", 1), lineEnt("ET-DUCT", 2)] },
      },
    } };
    const a = analyze([huge]);
    expect(a.lines.filter((l) => l.source === "ROAD")).toHaveLength(20000); // capped per source
    expect(a.lines.filter((l) => l.source === "ET")).toHaveLength(3); // utilities after it still read
    expect(a.missing).toEqual([]);
  });
});

describe("links inside links", () => {
  it("follows a file that links another file", () => {
    const inner = file("INNER.dxf", dxf("", poly("P", [[0, 0], [30, 0]])));
    const middle = file("MIDDLE.dxf", dxf(block("INNER", "", "INNER.dwg"), insert("INNER", "0", 500, 0)));
    const top = file("TOP.dxf", dxf(block("MIDDLE", "", "MIDDLE.dwg"), insert("MIDDLE", "0", 0, 100)));
    const a = analyze([top, middle, inner]);
    expect(a.lines).toHaveLength(1); expect(a.lines[0].pts[0]).toEqual({ e: 500, n: 100 }); expect(a.lines[0].source).toBe("INNER");
  });
  it("stops when two files link each other", () => {
    const a = file("A.dxf", dxf(block("B", "", "B.dwg"), insert("B", "0", 0, 0) + poly("L", [[0, 0], [10, 0]])));
    const b = file("B.dxf", dxf(block("A", "", "A.dwg"), insert("A", "0", 0, 0) + poly("L", [[0, 5], [10, 5]])));
    const r = analyze([a, b]);
    expect(r.lines.length).toBeGreaterThan(0); expect(r.lines.length).toBeLessThan(10);
  });
});

describe("symbols are not utilities", () => {
  it("ignores short lines inside blocks (manhole symbols, arrows) but keeps short lines drawn directly", () => {
    const symbol = block("MH", poly("0", [[0, 0], [1, 0], [1, 1]]) + poly("0", [[0, 0], [40, 0]]));
    const r = analyze([file("D.dxf", dxf(symbol, insert("MH", "SYM", 0, 0) + insert("MH", "SYM", 100, 0) + poly("PW", [[0, 0], [2, 0]])))]);
    expect(r.symbolsIgnored).toBe(2);
    expect(r.lines.filter((l) => l.layer === "PW")).toHaveLength(1); // a 2 m line in the drawing itself is kept
    expect(r.lines.filter((l) => l.layer === "SYM")).toHaveLength(2); // the 40 m lines inside the blocks are kept
  });
});

describe("short names from long file names", () => {
  it("drops the job and status codes", () => {
    expect(shortSource("XREF-CDM-E611-EXI-WA-SE_CD0.dwg")).toBe("WA-SE");
    expect(shortSource(`..\\200 UTILITIES\\${ET}.dwg`)).toBe("ET");
    expect(shortSource("XREF-CDM-E611-EXI-EL-TR_CD0")).toBe("EL-TR");
    expect(shortSource("02.Xref_Existing Combined Utilities Duct-Site Condition.dwg")).toBe("Existing Combined Utilities Duct-Site Condition");
    expect(shortSource("C057_COMBINED_UTILITY_SHEET_LAYOUT.dxf")).toBe("C057_COMBINED_UTILITY_SHEET_LAYOUT");
    expect(shortSource("irrigation.dxf")).toBe("irrigation");
  });
});

describe("picking linked files out of a whole folder", () => {
  const f = (name: string, lastModified = 1) => ({ name, lastModified });
  it("takes only the wanted names, from any subfolder, ignoring folders, capitals and other file types", () => {
    const all = [f("notes.txt"), f("OTHER.dwg"), f("xref-cdm-e611-exi-irr_cd0.DWG"), f(`${ET}.dxf`), f("photo.jpg")];
    expect(pickFromFolder(all, [`${IRR}.dwg`, `${ET}.dwg`, "MISSING.dwg"]).map((x) => x.name)).toEqual(["xref-cdm-e611-exi-irr_cd0.DWG", `${ET}.dxf`]);
  });
  it("when a name appears twice, the newest wins, and a DXF wins a tie", () => {
    expect(pickFromFolder([f(`${IRR}.dwg`, 5), f(`${IRR}.dwg`, 9)], [IRR])[0].lastModified).toBe(9);
    expect(pickFromFolder([f(`${IRR}.dwg`, 5), f(`${IRR}.dxf`, 5)], [IRR])[0].name).toBe(`${IRR}.dxf`);
  });
  it("returns nothing for an empty folder or nothing wanted", () => {
    expect(pickFromFolder([], [IRR])).toEqual([]); expect(pickFromFolder([f(`${IRR}.dxf`)], [])).toEqual([]);
  });
});
