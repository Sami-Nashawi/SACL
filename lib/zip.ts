// Reads drawing files out of a ZIP (for example an AutoCAD eTransmit package) in the browser,
// using only built-in browser features: the ZIP directory is parsed by hand and each entry is
// inflated with DecompressionStream. Only .dwg/.dxf entries are returned.
export type ZipEntry = { name: string; data: ArrayBuffer };

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

async function inflate(data: Uint8Array, method: number): Promise<ArrayBuffer> {
  if (method === 0) return data.slice().buffer as ArrayBuffer; // stored, not compressed
  if (method !== 8) throw new Error("unsupported ZIP compression");
  const source = new ReadableStream({ start(c) { c.enqueue(data); c.close(); } });
  const stream = source.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).arrayBuffer();
}

export async function drawingsFromZip(buf: ArrayBuffer): Promise<ZipEntry[]> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // Find the End Of Central Directory record by scanning backwards for its signature.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65536); i--) {
    if (u32(view, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a ZIP file");
  const count = u16(view, eocd + 10);
  let off = u32(view, eocd + 16);
  const out: ZipEntry[] = [];
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (u32(view, off) !== 0x02014b50) break;
    const method = u16(view, off + 10);
    const compSize = u32(view, off + 20);
    const nameLen = u16(view, off + 28);
    const extraLen = u16(view, off + 30);
    const commentLen = u16(view, off + 32);
    const localOff = u32(view, off + 42);
    const name = decoder.decode(bytes.subarray(off + 46, off + 46 + nameLen));
    off += 46 + nameLen + extraLen + commentLen;
    if (!/\.(dwg|dxf)$/i.test(name) || name.includes("__MACOSX")) continue;
    // The local header repeats name/extra lengths, which can differ from the directory's.
    const lNameLen = u16(view, localOff + 26);
    const lExtraLen = u16(view, localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const data = await inflate(bytes.subarray(start, start + compSize), method);
    out.push({ name: name.split(/[\\/]/).pop() ?? name, data });
  }
  return out;
}
