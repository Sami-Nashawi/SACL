// Regression tests for the 2026-12-26 full live test bug list.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import Locate from "@/components/Locate";
import LayoutUploader from "@/components/LayoutUploader";
import { NearbyLines } from "@/components/Layers";
import { Details } from "@/components/Readout";
import { fmtCount } from "@/lib/format";
import { UTILITY_CATEGORIES, displayLayerName, utilityCategory, OTHER_COLOR } from "@/lib/utility";
import { groupLayouts, type CableFull } from "@/lib/cable-types";
import { ADMIN_LINES_PAGE, pageAdminLines, sortAdminLines } from "@/lib/admin-lines";
import type { Line } from "@/lib/engine";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/MapView", () => ({ default: () => <div data-testid="map" /> }));
vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(async () => ({ ok: true, json: async () => ({ saved: 0 }) })),
  signOutAndRedirect: vi.fn(),
  friendlyError: (e: unknown) => (e instanceof Error ? e.message : "Something went wrong."),
}));
afterEach(cleanup);
beforeAll(() => {
  if (!File.prototype.text) File.prototype.text = function (this: Blob) {
    return new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(this); });
  };
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
    watchPosition: () => 1, clearWatch: () => {}, getCurrentPosition: () => {},
  } });
});

const line = (id: string, name: string, layer: string, pts: [number, number][]): Line =>
  ({ id, name, layer, color: "#123456", pts: pts.map(([e, n]) => ({ e, n })) });

describe("waiting for GPS shows no guidance at all", () => {
  it("hides the 'next part ends / Go to it' banner while waiting", () => {
    // Two short parts of one kind: the simulated position sits at the start of
    // part 1, so "this part ends in 5 m, next part…" would fire if not gated.
    const lines = [
      line("a", "Etisalat 1", "Etisalat", [[360000, 2803000], [360005, 2803000]]),
      line("b", "Etisalat 2", "Etisalat", [[360010, 2803000], [360060, 2803000]]),
    ];
    const { container } = render(<Locate title="T" lines={lines} zone={40} offline={false} />);
    expect(container.textContent).toContain("Waiting for a GPS fix");
    expect(container.textContent).not.toContain("This part ends");
    expect(container.textContent).not.toContain("Go to it");
    expect(container.textContent).not.toContain("Nearest lines");
    expect(container.textContent).not.toContain("Other lines nearby");
    expect(container.querySelector(".dist")).toBeNull();
  });
});

describe("kind chips", () => {
  it("shows an All chip and the kind chip even for a single-kind layout", () => {
    const lines = [line("a", "Etisalat 1", "Etisalat", [[360000, 2803000], [360100, 2803000]])];
    const { container } = render(<Locate title="T" lines={lines} zone={40} offline={false} />);
    const chips = [...container.querySelectorAll(".chips .chip")].map((c) => c.textContent?.trim());
    expect(chips).toEqual(["All 1", "Etisalat 1"]);
    // Hiding the only kind, then All brings it back.
    const kind = [...container.querySelectorAll(".chips .chip")][1];
    act(() => { fireEvent.click(kind); });
    expect(container.textContent).toContain("All kinds of lines are hidden");
    act(() => { fireEvent.click([...container.querySelectorAll(".chips .chip")][0]); });
    expect(container.textContent).not.toContain("All kinds of lines are hidden");
  });
});

describe("far-away guidance wording", () => {
  it("calls them Nearest lines, not nearby, beyond 500 m", () => {
    const { container } = render(<NearbyLines others={[{ id: "1", name: "Gas 1", layer: "Gas", color: "#fdd835", d: 22100 }]} onLock={() => {}} />);
    expect(container.textContent).toContain("Nearest lines");
    expect(container.textContent).not.toContain("nearby");
    expect(container.textContent).toContain("22.1 km");
  });
  it("hides chainage/from-start when far from the line", () => {
    const g = { distance: 7200, chainage: 7200, remaining: 0, bend: null } as never;
    const { container } = render(<Details g={g} distance={7200} zone={40} start={{ e: 360000, n: 2803000 }} here={{ e: 367200, n: 2803000 }} accuracy={3} weakFix={false} />);
    expect(container.textContent).toContain("You are 7.2 km from this line");
    expect(container.textContent).not.toContain("From start");
  });
});

describe("counts, colours and ETC mapping", () => {
  it("formats counts with thousands separators", () => {
    expect(fmtCount(5474)).toBe("5,474");
    expect(fmtCount(6215)).toBe("6,215");
    expect(fmtCount(17)).toBe("17");
  });
  it("every category colour is distinct from every other (and from Other grey)", () => {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const all = [...UTILITY_CATEGORIES.map((c) => [c.name, c.color] as const), ["Other", OTHER_COLOR] as const];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const d = Math.hypot(...rgb(all[i][1]).map((v, k) => v - rgb(all[j][1])[k]));
      expect(d, `${all[i][0]} vs ${all[j][0]}`).toBeGreaterThan(45);
    }
    // The collisions from the live test, specifically:
    expect(utilityCategory("AN-GS TELEPHONEOVERHEADLINE")?.color).not.toBe(utilityCategory("ET BOX")?.color);
    expect(utilityCategory("GS-EM X")?.color).not.toBe(utilityCategory("ST 16m")?.color);
  });
  it("ETC maps to Etisalat, including a blank-layer line named ETC 1", () => {
    expect(utilityCategory("ETC")?.name).toBe("Etisalat");
    expect(displayLayerName("Other", "ETC 1")).toBe("Etisalat");
    expect(displayLayerName("", "ETC 1")).toBe("Etisalat");
    const mk = (id: string, name: string, layer: string): CableFull => ({
      id, name, project: "ETC 1", layer, color: "#e0524d", zone: 40, lengthM: 1400,
      minE: 0, maxE: 1, minN: 0, maxN: 1, updatedAt: "", points: [[0, 0], [1, 1]],
    });
    const [layout] = groupLayouts([mk("1", "ETC 1", "Other")]);
    // Shown as Etisalat in its standard colour — the stored guessed colour loses.
    expect(layout.layers).toEqual([{ layer: "Etisalat", count: 1, color: utilityCategory("ETC")?.color }]);
  });
  it("proposed kinds keep their (Proposed) name", () => {
    expect(displayLayerName("Storm Water (Proposed)")).toBe("Storm Water (Proposed)");
  });
});

describe("admin lines list", () => {
  const mk = (n: number) => ({ id: String(n), name: `Electrical ${n}`, layer: "Electrical", lengthM: 59 });
  it("sorts numerically, not lexicographically", () => {
    expect(sortAdminLines([mk(100), mk(2), mk(10), mk(1)]).map((c) => c.name))
      .toEqual(["Electrical 1", "Electrical 2", "Electrical 10", "Electrical 100"]);
  });
  it("pages a huge layout and searches across names", () => {
    const lines = Array.from({ length: 5474 }, (_, i) => mk(i + 1));
    const first = pageAdminLines(lines, "", ADMIN_LINES_PAGE);
    expect(first.total).toBe(5474);
    expect(first.rows).toHaveLength(ADMIN_LINES_PAGE);
    expect(first.rows[0].name).toBe("Electrical 1");
    const found = pageAdminLines(lines, "Electrical 5474", ADMIN_LINES_PAGE);
    expect(found.rows.map((c) => c.name)).toEqual(["Electrical 5474"]);
    expect(pageAdminLines(lines, "zzzz", ADMIN_LINES_PAGE).total).toBe(0);
  });
});

describe("uploader existing-layout warning", () => {
  const pair = (code: number, value: string | number) => `${String(code).padStart(3)}\n${value}\n`;
  const dxf = pair(0, "SECTION") + pair(2, "ENTITIES")
    + pair(0, "LWPOLYLINE") + pair(8, "PW") + pair(90, 2) + pair(70, 0)
    + pair(10, 358000) + pair(20, 2799000) + pair(10, 358100) + pair(20, 2799000)
    + pair(0, "ENDSEC") + pair(0, "EOF");
  it("warns clearly when the layout name already exists, without blocking", async () => {
    const { container } = render(<LayoutUploader existing={["C057_UTILITIES_ONLY"]} onSaved={() => {}} />);
    const input = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
    const f = new File([dxf], "C057_UTILITIES_ONLY.dxf", { lastModified: 1 });
    Object.defineProperty(input, "files", { configurable: true, value: [f] });
    act(() => { fireEvent.change(input); });
    await waitFor(() => expect(container.textContent).toContain("already exists"));
    expect(container.textContent).toContain("nothing is deleted or overwritten");
    expect(container.textContent).toContain("change the name above");
    // Still saveable: the choice stays with the admin.
    const save = [...container.querySelectorAll("button")].find((b) => /^Save /.test(b.textContent ?? "")) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
  });
});
