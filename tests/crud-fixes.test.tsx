// Regression tests for the 2026-12-26 CRUD-test bug list.
import { describe, expect, it } from "vitest";
import { kindColor, unmappedColor } from "@/lib/utility";
import { colorDistance, nearDuplicateColor } from "@/lib/colors";
import { generateTempPassword, TEMP_PASSWORD_CHARS } from "@/lib/temp-password";
import { deleteUserError } from "@/lib/user-guards";
import { groupLayouts, type CableFull } from "@/lib/cable-types";
import { groupLines } from "@/lib/grouping";

describe("unmapped kinds get distinct deterministic shades", () => {
  it("AN-GS 0 and AN-GS INT differ; same kind always same shade", () => {
    expect(unmappedColor("AN-GS 0")).not.toBe(unmappedColor("AN-GS INT"));
    expect(unmappedColor("AN-GS INT")).toBe(unmappedColor("an-gs int"));
    expect(kindColor("AN-GS 0")).toBe(unmappedColor("AN-GS 0"));
    expect(kindColor("Etisalat")).toBe("#7b1fa2"); // known kinds keep standard colour
  });
  it("dashboard grouping and uploader grouping agree on the shade", () => {
    const mk = (id: string, layer: string): CableFull => ({
      id, name: `${layer} ${id}`, project: "C057", layer, color: "", zone: 40, lengthM: 10,
      minE: 0, maxE: 1, minN: 0, maxN: 1, updatedAt: "", points: [[0, 0], [1, 1]],
    });
    const [layout] = groupLayouts([mk("1", "AN-GS 0"), mk("2", "AN-GS INT")]);
    const byLayer = Object.fromEntries(layout.layers.map((l) => [l.layer, l.color]));
    expect(byLayer["AN-GS 0"]).not.toBe(byLayer["AN-GS INT"]);
    const groups = groupLines([
      { name: "a", layer: "AN-GS 0", source: "S", pts: [{ e: 1, n: 1 }, { e: 2, n: 2 }] },
      { name: "b", layer: "AN-GS INT", source: "S", pts: [{ e: 1, n: 1 }, { e: 2, n: 2 }] },
    ], "layer");
    for (const g of groups) expect(g.color).toBe(byLayer[g.label]);
  });
});

describe("temporary passwords", () => {
  it("no ambiguous characters, grouped in fours, long enough", () => {
    expect(TEMP_PASSWORD_CHARS).not.toMatch(/[0O1lI]/);
    for (let i = 0; i < 50; i++) {
      const pw = generateTempPassword();
      expect(pw).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
      expect(pw).not.toMatch(/[0O1lI]/);
      expect(pw.length).toBeGreaterThanOrEqual(8);
    }
  });
});

describe("delete user guards", () => {
  const admin = { id: "a1", role: "ADMIN" as const };
  const engineer = { id: "e1", role: "ENGINEER" as const };
  it("cannot delete yourself", () => {
    expect(deleteUserError("a1", admin, 3)).toMatch(/your own/);
  });
  it("cannot delete the last administrator", () => {
    expect(deleteUserError("me", admin, 1)).toMatch(/last administrator/);
    expect(deleteUserError("me", admin, 2)).toBeNull();
  });
  it("engineers and missing users", () => {
    expect(deleteUserError("me", engineer, 1)).toBeNull();
    expect(deleteUserError("me", null, 1)).toBe("User not found");
  });
});

describe("near-duplicate recolour warning", () => {
  const kinds = [
    { layer: "Etisalat", color: "#7b1fa2" },
    { layer: "Water", color: "#1565c0" },
  ];
  it("warns on a very close colour, not on a distinct one, never on itself", () => {
    expect(nearDuplicateColor("#7c20a3", "DU", kinds)?.layer).toBe("Etisalat");
    expect(nearDuplicateColor("#fdd835", "Gas", kinds)).toBeNull();
    expect(nearDuplicateColor("#7b1fa2", "Etisalat", kinds)).toBeNull();
    expect(colorDistance("#000000", "#ffffff")).toBeGreaterThan(400);
    expect(colorDistance("bad", "#ffffff")).toBe(Infinity);
  });
  it("names the NEAREST kind, not the first within threshold (live bug)", () => {
    // Irrigation comes first and is within the old 70 threshold, but AN-GS INT
    // is 1 step away — the warning must name AN-GS INT.
    const live = [
      { layer: "Irrigation", color: "#2e7d32" },
      { layer: "Sewerage", color: "#6d4c41" },
      { layer: "AN-GS INT", color: "#5f7355" },
    ];
    expect(nearDuplicateColor("#5f7356", "AN-GS 0", live)?.layer).toBe("AN-GS INT");
    // Default muted shades must not warn against Sewerage/Irrigation.
    expect(nearDuplicateColor("#6a5a7a", "AN-GS 0", live)).toBeNull();
    expect(nearDuplicateColor("#5f7355", "AN-GS INT", live)).toBeNull();
  });
});
