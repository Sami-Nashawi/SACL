// Regression tests for the 2026-12-26 live-retest bug list (7 bugs).
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import Locate from "@/components/Locate";
import LayoutUploader from "@/components/LayoutUploader";
import { minZoomForExtent } from "@/lib/map";
import { toLatLon } from "@/lib/geo";
import type { Line } from "@/lib/engine";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/MapView", () => ({
  default: (p: { targetId: string }) => <div data-testid="map" data-target={p.targetId} />,
}));
vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn(async () => ({ ok: true, json: async () => ({ saved: 0 }) })),
  signOutAndRedirect: vi.fn(),
  friendlyError: () => "Something went wrong.",
}));
afterEach(cleanup);

let emit: (lat: number, lon: number, acc?: number) => void = () => {};
beforeAll(() => {
  if (!File.prototype.text) File.prototype.text = function (this: Blob) {
    return new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(this); });
  };
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
    watchPosition: (ok: (p: unknown) => void) => { emit = (latitude, longitude, accuracy = 3) => ok({ coords: { latitude, longitude, accuracy } }); return 1; },
    clearWatch: () => {}, getCurrentPosition: () => {},
  } });
});

describe("map zoom-out floor", () => {
  it("C057 extent (13.9 x 20.2 km) floors at 11 so Fit still frames it", () => {
    expect(minZoomForExtent(13911, 20237, 800, 500)).toBe(11); // desktop
    expect(minZoomForExtent(13911, 20237, 360, 420)).toBe(11); // phone
  });
  it("small layouts floor much closer in, never whole-city", () => {
    expect(minZoomForExtent(1000, 1000, 800, 500)).toBeGreaterThanOrEqual(15);
    expect(minZoomForExtent(200, 200, 800, 500)).toBe(17);
    expect(minZoomForExtent(0, 0, 800, 500)).toBe(11);
  });
});

describe("locking pins the exact line", () => {
  const line = (id: string, name: string, n: number): Line => ({
    id, name, layer: "Street Light", color: "#f97316",
    pts: [{ e: 360000, n }, { e: 360100, n }],
  });
  it("two lines with the same name: Lock picks the tapped one by id and stays", () => {
    // Same displayed name, different ids — the Street Light 361/514 mix-up.
    const lines = [line("id-361", "Street Light 361", 2803000), line("id-514", "Street Light 361", 2803010), line("id-x", "Street Light 9", 2803050)];
    const { container } = render(<Locate title="T" lines={lines} zone={40} offline={false} />);
    const c = toLatLon(40, 360050, 2803001); // standing on id-361
    for (let i = 0; i < 4; i++) act(() => emit(c.lat, c.lon, 3));
    const row = [...container.querySelectorAll(".nearrow")].find((b) => b.textContent?.includes("Street Light 361"));
    expect(row).toBeTruthy(); // id-514 is the nearby same-name line
    act(() => { fireEvent.click(row!); });
    expect(container.querySelector("[data-testid=map]")?.getAttribute("data-target")).toBe("id-514");
    expect(container.textContent).toContain("Locked");
    // Walk onto id-361: the lock must not swap back.
    const c2 = toLatLon(40, 360050, 2803000);
    for (let i = 0; i < 4; i++) act(() => emit(c2.lat, c2.lon, 3));
    expect(container.querySelector("[data-testid=map]")?.getAttribute("data-target")).toBe("id-514");
  });
});

describe("uploader counts and existing-name warning", () => {
  const pair = (code: number, value: string | number) => `${String(code).padStart(3)}\n${value}\n`;
  const poly = (i: number) => pair(0, "LWPOLYLINE") + pair(8, "ET-DUCT") + pair(90, 2) + pair(70, 0)
    + pair(10, 358000 + i) + pair(20, 2799000) + pair(10, 358100 + i) + pair(20, 2799000);
  const dxf = pair(0, "SECTION") + pair(2, "ENTITIES")
    + Array.from({ length: 1234 }, (_, i) => poly(i)).join("")
    + pair(0, "ENDSEC") + pair(0, "EOF");
  it("file row uses thousands separators and the save bar repeats the merge warning", async () => {
    const { container } = render(<LayoutUploader existing={["BIG"]} onSaved={() => {}} />);
    const input = container.querySelector('input[type=file]:not([webkitdirectory])') as HTMLInputElement;
    const f = new File([dxf], "BIG.dxf", { lastModified: 1 });
    Object.defineProperty(input, "files", { configurable: true, value: [f] });
    act(() => { fireEvent.change(input); });
    await waitFor(() => expect(container.textContent).toContain("1,234 lines"), { timeout: 8000 });
    expect(container.textContent).not.toContain("1234 lines");
    // Warning banner + the same warning inside the sticky save bar.
    await waitFor(() => expect(container.querySelector(".existing-warning")?.textContent ?? "").toContain("already exists"));
    expect(container.querySelector(".savebar")?.textContent).toContain("already exists — lines merge in, duplicates skipped");
  });
});
