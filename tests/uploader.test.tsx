// The upload screen, driven the way a person uses it: choose a sheet, see what it needs, pick the folder that holds the rest.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import LayoutUploader, { SAVE_CHUNK, SAVE_PARALLEL } from "@/components/LayoutUploader";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(async () => ({ ok: true, json: async () => ({ saved: 0 }) })),
  friendlyError: (e: unknown) => e instanceof DOMException && e.name === "AbortError" ? "The server took too long to answer." : e instanceof TypeError ? "No connection. Try again." : e instanceof Error ? e.message : "Something went wrong.",
}));
afterEach(cleanup);
beforeAll(() => { // older test browsers lack File.text()
  if (!File.prototype.text) File.prototype.text = function (this: Blob) { return new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(this); }); };
});

const pair = (code: number, value: string | number) => `${String(code).padStart(3)}\n${value}\n`;
const poly = (layer: string, pts: [number, number][]) => pair(0, "LWPOLYLINE") + pair(8, layer) + pair(90, pts.length) + pair(70, 0) + pts.map(([x, y]) => pair(10, x) + pair(20, y)).join("");
const block = (name: string, xref: string) => pair(0, "BLOCK") + pair(8, "0") + pair(2, name) + pair(70, 4) + pair(10, 0) + pair(20, 0) + pair(30, 0) + pair(3, name) + pair(1, xref) + pair(0, "ENDBLK") + pair(8, "0");
const insert = (name: string) => pair(0, "INSERT") + pair(8, "0") + pair(2, name) + pair(10, 0) + pair(20, 0) + pair(30, 0);
const dxf = (blocks: string, entities: string) => pair(0, "SECTION") + pair(2, "BLOCKS") + blocks + pair(0, "ENDSEC") + pair(0, "SECTION") + pair(2, "ENTITIES") + entities + pair(0, "ENDSEC") + pair(0, "EOF");
const file = (name: string, text: string, rel = name) => Object.assign(new File([text], name, { lastModified: 1 }), { webkitRelativePath: rel });

const FOLDER = "..\\Downloads\\C057\\200 UTILITIES";
const SHEET = file("SHEET.dxf", dxf(["IRR", "ET"].map((n) => block(`XREF-CDM-E611-EXI-${n}_CD0`, `${FOLDER}\\XREF-CDM-E611-EXI-${n}_CD0.dwg`)).join(""),
  ["IRR", "ET"].map((n) => insert(`XREF-CDM-E611-EXI-${n}_CD0`)).join("") + poly("RD_EDGE", [[358000, 2799000], [358100, 2799000]])));
const IRR = file("XREF-CDM-E611-EXI-IRR_CD0.dxf", dxf("", poly("PIPE", [[358000, 2799050], [358200, 2799050]]) + poly("PIPE", [[358400, 2799050], [358600, 2799050]])), "project/200 UTILITIES/XREF-CDM-E611-EXI-IRR_CD0.dxf");
// the Etisalat drawing itself links another drawing (links inside links)
const ET = file("XREF-CDM-E611-EXI-ET_CD0.dxf", dxf(block("XREF-CDM-E611-EXI-DU_CD0", `x\\XREF-CDM-E611-EXI-DU_CD0.dwg`), insert("XREF-CDM-E611-EXI-DU_CD0") + ["a", "b", "c"].map((_, i) => poly("ET-DUCT", [[358000 + i * 300, 2799100], [358200 + i * 300, 2799100]])).join("")), "project/200 UTILITIES/XREF-CDM-E611-EXI-ET_CD0.dxf");
const DU = file("XREF-CDM-E611-EXI-DU_CD0.dxf", dxf("", poly("DU-LINE", [[358000, 2799150], [358300, 2799150]])), "project/deeper/XREF-CDM-E611-EXI-DU_CD0.dxf");
const JUNK = [file("notes.txt", "hello", "project/notes.txt"), file("UNRELATED.dxf", "this is not a dxf at all", "project/UNRELATED.dxf"), file("photo.dwg", "not a dwg", "project/photo.dwg")];

const pick = (c: HTMLElement, sel: string, files: File[]) => { const input = c.querySelector(sel) as HTMLInputElement; Object.defineProperty(input, "files", { configurable: true, value: files }); act(() => { fireEvent.change(input); }); };
const view = () => render(<LayoutUploader existing={[]} onSaved={() => {}} />);
const text = (c: HTMLElement) => c.textContent ?? "";

describe("sheet that links other drawings", () => {
  it("choosing only the sheet shows its own lines and says exactly what is missing and where to look", async () => {
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [SHEET]);
    await waitFor(() => expect(text(container)).toContain("needs 2 other drawings"));
    expect(text(container)).toContain("XREF-CDM-E611-EXI-IRR_CD0.dwg");
    expect(text(container)).toContain("XREF-CDM-E611-EXI-ET_CD0.dwg");
    expect(text(container)).toContain("..\\Downloads\\C057\\200 UTILITIES"); // where the sheet expects them
    expect(container.querySelector("input[webkitdirectory]")).not.toBeNull(); // the folder button is right there
    await waitFor(() => expect(text(container)).toContain("1 line in 1 kind"));   // only the road edge from the sheet itself
  });

  it("picking the folder finds the linked drawings by name, even inside subfolders and links inside links, and ignores everything else", async () => {
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [SHEET]);
    await waitFor(() => expect(text(container)).toContain("needs 2 other drawings"));
    pick(container, "input[webkitdirectory]", [...JUNK, DU, ET, IRR]);                      // a messy folder: shuffled, with junk
    await waitFor(() => expect(text(container)).toContain("Found and read all 3 linked drawings"), { timeout: 5000 });
    expect(text(container)).not.toContain("This sheet needs");                                // nothing missing any more
    expect(container.querySelector('[role=alert]')).toBeNull();                              // the junk files were never opened
    await waitFor(() => expect(text(container)).toContain("7 lines in 4 kinds"));             // the sheet 1 + irrigation 2 + Etisalat 3 + du 1
    const names = [...container.querySelectorAll(".layerhead input:not([type])")].map((i) => (i as HTMLInputElement).value);
    expect(names.sort()).toEqual(["DU", "Etisalat", "Irrigation", "SHEET"].sort());
  });

  it("says so clearly when the folder does not contain what the sheet needs", async () => {
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [SHEET]);
    await waitFor(() => expect(text(container)).toContain("needs 2 other drawings"));
    pick(container, "input[webkitdirectory]", JUNK);
    await waitFor(() => expect(text(container)).toContain("None of the linked drawings are in that folder"));
    expect(text(container)).toContain("needs 2 other drawings"); // still listed
  });

  it("a folder with only some of them reads those and keeps listing the rest", async () => {
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [SHEET]);
    await waitFor(() => expect(text(container)).toContain("needs 2 other drawings"));
    pick(container, "input[webkitdirectory]", [IRR]);
    await waitFor(() => expect(text(container)).toContain("Found and read 1 linked drawings. 1 are still missing"));
    expect(text(container)).toContain("needs 1 other drawing");
    expect(text(container)).toContain("XREF-CDM-E611-EXI-ET_CD0.dwg");
  });

  it("a combined-utilities xref is split by layer into separate kinds, furniture unticked", async () => {
    const sheet = file("SHEET2.dxf", dxf(block("XREF-UTIL", "x\\XREF-UTIL.dwg"), insert("XREF-UTIL")));
    const util = file("XREF-UTIL.dxf", dxf("",
      poly("PW", [[358000, 2799050], [358200, 2799050]]) +
      poly("ETC_DUCT", [[358000, 2799100], [358200, 2799100]]) +
      poly("RD_EDGE", [[358000, 2799000], [358200, 2799000]])));
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [sheet, util]);
    await waitFor(() => expect(text(container)).toContain("3 lines in 3 kinds"));
    const names = [...container.querySelectorAll(".layerhead input:not([type])")].map((i) => (i as HTMLInputElement).value);
    expect(names).toEqual(["Etisalat", "Water", "RD_EDGE"]); // utilities first, road edge last
    expect(text(container)).toContain("1 unticked because their layer is not a utility");
    expect(text(container)).toContain("Save 2 lines"); // the road edge is not saved unless ticked
  });

  it("a DWG that cannot be opened gives a plain message with the way out", async () => {
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [file("broken.dwg", "not really a dwg")]);
    await waitFor(() => expect(container.querySelector("[role=alert]")?.textContent ?? "").toContain("broken.dwg: could not be opened here"));
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Save it as DXF");
  });
});

describe("saving a big layout", () => {
  const mockFetch = vi.mocked(apiFetch);
  // 501 lines like the real C057 utilities file: several 100-line chunks plus a remainder.
  const LINES = 501;
  const big = () => file("BIG.dxf", dxf("", Array.from({ length: LINES }, (_, i) =>
    poly("PW", [[358000 + i + 0.12345, 2799000.98765], [358100 + i, 2799000]])).join("")));
  const okChunk = async (_url: string, init?: { body?: string }) =>
    ({ ok: true, json: async () => ({ saved: JSON.parse(init?.body ?? "{}").cables?.length ?? 0 }) }) as Response;
  const saveButton = (c: HTMLElement) => [...c.querySelectorAll("button")].find((b) => /^Save /.test(b.textContent ?? "")) as HTMLButtonElement;

  it("sends lines in small parallel chunks with a long timeout, not one huge request", async () => {
    mockFetch.mockReset();
    let active = 0, maxActive = 0;
    mockFetch.mockImplementation((async (url: string, init?: { body?: string }) => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return okChunk(url, init);
    }) as never);
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [big()]);
    await waitFor(() => expect(text(container)).toContain(`Save ${LINES.toLocaleString()} lines`));
    fireEvent.click(saveButton(container));
    await waitFor(() => expect(text(container)).toContain(`Saved ${LINES.toLocaleString()} lines into "BIG".`));
    expect(SAVE_CHUNK).toBe(100);
    expect(mockFetch).toHaveBeenCalledTimes(6); // 501 lines = 5 chunks of 100 + 1
    const bodies = mockFetch.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body));
    expect(bodies.map((b) => b.cables.length)).toEqual([100, 100, 100, 100, 100, 1]);
    expect(mockFetch.mock.calls.every((c) => (c[1] as { timeoutMs?: number }).timeoutMs === 120000)).toBe(true);
    expect(maxActive).toBeGreaterThan(1); // chunks really overlap
    expect(maxActive).toBeLessThanOrEqual(SAVE_PARALLEL);
    expect(bodies[0].cables[0].points[0]).toEqual([358000.123, 2799000.988]); // mm rounding shrinks the payload
  });

  it("a failed chunk keeps the saved part, says so, and retry sends only the rest", async () => {
    mockFetch.mockReset();
    // Only the last chunk (the single remaining line) times out; the five
    // 100-line chunks before it all land, whichever order they finish in.
    mockFetch.mockImplementation((async (url: string, init?: { body?: string }) => {
      const cables = JSON.parse(init?.body ?? "{}").cables ?? [];
      if (cables.length === 1) throw new DOMException("aborted", "AbortError");
      return okChunk(url, init);
    }) as never);
    const { container } = view();
    pick(container, 'input[type=file]:not([webkitdirectory])', [big()]);
    await waitFor(() => expect(text(container)).toContain(`Save ${LINES.toLocaleString()} lines`));
    fireEvent.click(saveButton(container));
    await waitFor(() => expect(text(container)).toContain(`Saved ${(LINES - 1).toLocaleString()} of ${LINES.toLocaleString()} lines`));
    expect(text(container)).toContain("The server took too long to answer."); // timeout, not "No connection"
    expect(text(container)).toContain("remaining 1 line");
    expect(text(container)).toContain("Save 1 line"); // saved rows left the list, retry continues with the rest
    mockFetch.mockImplementation(okChunk as never);
    fireEvent.click(saveButton(container));
    await waitFor(() => expect(text(container)).toContain('Saved 1 line into "BIG".'));
    const last = JSON.parse((mockFetch.mock.calls.at(-1)?.[1] as { body: string }).body);
    expect(last.cables).toHaveLength(1);
  });
});
