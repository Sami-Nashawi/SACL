import { describe, expect, it } from "vitest";
import { drawingsFromZip } from "@/lib/zip";

// Builds a tiny ZIP in memory (stored entries) the way eTransmit would, with one DXF,
// one DWG in a subfolder, and a text file that must be ignored.
function makeZip(entries: { name: string; data: string }[]): ArrayBuffer {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const data = enc.encode(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(20, data.length, true); // compressed size (stored)
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(eocd.buffer)];
  const buf = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) { buf.set(c, at); at += c.length; }
  return buf.buffer as ArrayBuffer;
}

describe("drawingsFromZip", () => {
  it("returns only the drawings, by base name", async () => {
    const zip = makeZip([
      { name: "C057 SHEET.dxf", data: "sheet" },
      { name: "200 UTILITIES/XREF-WA-SE.dwg", data: "water" },
      { name: "notes.txt", data: "ignore me" },
    ]);
    const out = await drawingsFromZip(zip);
    expect(out.map((e) => e.name)).toEqual(["C057 SHEET.dxf", "XREF-WA-SE.dwg"]);
    expect(new TextDecoder().decode(out[1].data)).toBe("water");
  });
  it("rejects a file that is not a ZIP", async () => {
    await expect(drawingsFromZip(new TextEncoder().encode("hello").buffer as ArrayBuffer)).rejects.toThrow();
  });
});
