// Clean utility naming: raw drawing kinds ("ET etisalat DUCT") shown as categories
// ("Etisalat") everywhere, with standard colours and no re-upload of saved layouts.
import { describe, expect, it, vi } from "vitest";
import { displayLayerName, displayLineName, isProposedWork, utilityCategory } from "@/lib/utility";
import { groupLayouts, toLines, type CableFull } from "@/lib/cable-types";

const name = (raw: string) => utilityCategory(raw)?.name ?? null;

describe("utility category mapping", () => {
  it("maps the C057 raw kinds by source prefix", () => {
    expect(name("ET etisalat DUCT")).toBe("Etisalat");
    expect(name("ET EX_ETC_DUCT")).toBe("Etisalat");
    expect(name("ET BOX")).toBe("Etisalat");
    expect(name("Etisalat Future Duct")).toBe("Etisalat");
    expect(name("DU DU DUCT")).toBe("DU");
    expect(name("EL-SE Existing_132kV_UGL")).toBe("Electrical");
    expect(name("EL-SE ELECTRIC PYLON")).toBe("Electrical");
    expect(name("ST 16m Ex. 2x600 HPS")).toBe("Street Light");
    expect(name("Street Light Future Duct")).toBe("Street Light");
    expect(name("IRR TSE MAIN")).toBe("Irrigation");
    expect(name("WA-EWA EX WATER PIPELINE")).toBe("Water");
    expect(name("SWD Gully")).toBe("Storm Water");
    expect(name("SWD GullyConnection")).toBe("Storm Water");
    expect(name("GS-EM GAS MAIN")).toBe("Gas");
    expect(name("SEW FOUL SEWER")).toBe("Sewerage");
  });

  it("reads AN-GS (mixed existing utilities) by keyword, never as all gas", () => {
    expect(name("AN-GS ELECTRICCABLEMARKER")).toBe("Electrical");
    expect(name("AN-GS ELECTRICPOST")).toBe("Electrical");
    expect(name("AN-GS OVERHEADPOWERLINE")).toBe("Electrical");
    expect(name("AN-GS TRANSMISSIONTOWER")).toBe("Electrical");
    expect(name("AN-GS TELEPHONEOVERHEADLINE")).toBe("Telephone");
    expect(name("AN-GS EGPC-GASPIPE")).toBe("Gas");
    expect(name("AN-GS Fule Jet Pipe Line")).toBe("Gas");
    expect(name("AN-GS SEPTICTANK")).toBe("Sewerage");
    expect(name("AN-GS INT")).toBeNull();
    expect(name("AN-GS 0")).toBeNull();
  });

  it("an explicit utility named in the layer beats the drawing prefix", () => {
    expect(name("DU PROPOSED ETISALAT LINE")).toBe("Etisalat"); // Sami's case: Etisalat work inside the DU drawing
    expect(name("DU ETC DUCT")).toBe("Etisalat");
    expect(name("ET DU DUCT")).toBe("DU");
    expect(name("WA IRRIGATION MAIN")).toBe("Irrigation");
    expect(name("ET GAS PIPE")).toBe("Gas");
    expect(name("DU STREET LIGHT CABLE")).toBe("Street Light");
    expect(name("ST SEWER LINE")).toBe("Sewerage");
    // Generic layers keep the prefix; component words do not override it.
    expect(name("DU DUCT")).toBe("DU");
    expect(name("ET BOX")).toBe("Etisalat");
    expect(name("ST OHL")).toBe("Street Light"); // street-light overhead line, not Electrical
    expect(name("IRR WATER MAIN")).toBe("Irrigation"); // "water" alone does not claim potable Water
    expect(name("DU DU DUCT")).toBe("DU");
  });

  it("proposed/future work is detected by whole token", () => {
    for (const l of ["DU_PRO_JRC_BOX", "SWD Proposed Drainage Line", "ST future light", "Etisalat Future Duct",
      "WA-EWA EARLIER PROPOSED DN1600 WATER PIPELINE", "WA-EWA PRO-WO", "PROP_ETC_DUCT", "PROPOSAL GAS MAIN"])
      expect(isProposedWork(l), l).toBe(true);
    for (const l of ["DU DU DUCT", "DU SPAN_ASBUILT", "ET EX_ETC_DUCT", "ROAD_PROFILE", "APPROVED_DUCT", "IRR EX_TSE_LINE"])
      expect(isProposedWork(l), l).toBe(false);
  });

  it("a saved proposed kind stays visibly proposed under its clean utility", () => {
    // The uploader saves proposed lines under e.g. "Storm Water (Proposed)" when the
    // admin leaves them ticked; on site they must not read as already in the ground.
    for (const [saved, clean] of [["Storm Water (Proposed)", "Storm Water"], ["DU (Proposed)", "DU"],
      ["Street Light (Proposed)", "Street Light"], ["Water (Proposed)", "Water"], ["Etisalat (Proposed)", "Etisalat"],
      ["Electrical (Proposed)", "Electrical"], ["Gas (Proposed)", "Gas"], ["Irrigation (Proposed)", "Irrigation"]] as const) {
      expect(displayLayerName(saved), saved).toBe(saved);
      expect(displayLineName(`${saved} 3`, saved), saved).toBe(`${saved} 3`);
    }
  });

  it("guards against false positives", () => {
    expect(name("SWD")).toBe("Storm Water"); // ST prefix must not claim SWD
    expect(name("STREET")).toBeNull(); // street alone is not street light
    expect(name("STORM WATER")).toBe("Storm Water"); // not potable Water
    expect(name("SURFACE WATER DRAIN")).toBe("Storm Water");
    expect(name("HOTEL")).toBeNull(); // "tel" inside hotel
    expect(name("AIR VALVE")).toBeNull(); // "lv" inside valve
    expect(name("PWR_CABLE")).toBe("Electrical"); // power, not water
    expect(name("EX-AsBuilt Gully Connection Line")).toBe("Storm Water");
    expect(name("FENCE")).toBeNull();
    expect(name("")).toBeNull();
  });

  it("standard colours, DU distinct from Etisalat, sewerage brown vs storm teal", () => {
    expect(utilityCategory("ET BOX")?.color).toBe("#7b1fa2");
    expect(utilityCategory("DU DU DUCT")?.color).toBe("#c2185b");
    expect(utilityCategory("EL-SE 0")?.color).toBe("#d32f2f");
    expect(utilityCategory("ST 16m")?.color).toBe("#ef6c00");
    expect(utilityCategory("WA-EWA X")?.color).toBe("#1565c0");
    expect(utilityCategory("IRR X")?.color).toBe("#2e7d32");
    expect(utilityCategory("SEW X")?.color).toBe("#6d4c41");
    expect(utilityCategory("SWD X")?.color).toBe("#29b6f6");
    expect(utilityCategory("GS-EM X")?.color).toBe("#fdd835");
    expect(utilityCategory("AN-GS TELEPHONEOVERHEADLINE")?.color).toBe("#00838f");
  });

  it("unrecognised kinds keep their original name; blank is Other", () => {
    expect(displayLayerName("AN-GS INT")).toBe("AN-GS INT");
    expect(displayLayerName("")).toBe("Other");
    expect(displayLayerName("Etisalat")).toBe("Etisalat"); // already clean
  });

  it("auto line names become clean; renamed lines are shown as saved", () => {
    expect(displayLineName("ET etisalat DUCT 12", "ET etisalat DUCT")).toBe("Etisalat 12");
    expect(displayLineName("ET etisalat DUCT part 12", "ET etisalat DUCT")).toBe("Etisalat 12");
    expect(displayLineName("EX-AsBuilt Gully Connection Line- 1", "EX-AsBuilt Gully Connection Line")).toBe("Storm Water 1");
    expect(displayLineName("Near the mosque gate", "ET etisalat DUCT")).toBe("Near the mosque gate");
  });

  it("saved layouts aggregate raw kinds into categories with counts and colours", () => {
    const mk = (id: string, layer: string, color = ""): CableFull => ({
      id, name: `${layer} ${id}`, project: "C057", layer, color, zone: 40, lengthM: 10,
      minE: 0, maxE: 1, minN: 0, maxN: 1, updatedAt: "", points: [[0, 0], [1, 1]],
    });
    const cables = [mk("1", "ET etisalat DUCT", "#7b1fa2"), mk("2", "ET BOX"), mk("3", "DU DU DUCT", "#7b1fa2"), mk("4", "AN-GS INT", "#fdd835"), mk("5", "AN-GS 0", "!#123456")];
    const [layout] = groupLayouts(cables);
    expect(layout.layers).toEqual(expect.arrayContaining([
      { layer: "Etisalat", count: 2, color: "#7b1fa2" },
      { layer: "DU", count: 1, color: "#c2185b" }, // saved purple overridden by DU magenta
      { layer: "AN-GS INT", count: 1, color: "#5f7355" }, // unrecognised gets its own muted shade, not the saved Gas-amber
      { layer: "AN-GS 0", count: 1, color: "#123456" }, // admin-chosen colour still wins
    ]));
    const lines = toLines(cables);
    expect(lines.map((l) => [l.name, l.layer])).toEqual([
      ["Etisalat 1", "Etisalat"], ["Etisalat 2", "Etisalat"], ["DU 3", "DU"], ["AN-GS INT 4", "AN-GS INT"], ["AN-GS 0 5", "AN-GS 0"],
    ]);
  });
});

// Admin recolouring a category must update every underlying raw layer, marked admin-chosen.
const state = vi.hoisted(() => ({ updates: [] as { where: unknown; data: unknown }[] }));
vi.mock("@/lib/db", () => ({
  db: {
    cable: {
      findMany: async () => [{ id: "1", name: "ET etisalat DUCT 1", layer: "ET etisalat DUCT" }, { id: "2", name: "ET BOX 1", layer: "ET BOX" }, { id: "3", name: "DU DU DUCT 1", layer: "DU DU DUCT" }, { id: "4", name: "ETC 9", layer: "Other" }],
      updateMany: async (a: { where: unknown; data: unknown }) => { state.updates.push(a); return { count: 2 }; },
    },
  },
}));
vi.mock("@/lib/session", () => ({ authorize: async () => ({ user: { id: "u1", role: "admin" } }) }));

describe("admin category colour", () => {
  it("PATCH /api/layouts recolours all raw layers of the category, marked admin-chosen", async () => {
    const { PATCH } = await import("@/app/api/layouts/route");
    const req = { json: async () => ({ project: "C057", layer: "Etisalat", color: "#123456" }) } as never;
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    expect(state.updates).toEqual([{
      where: { id: { in: ["1", "2", "4"] } }, // incl. the blank-layer ETC line shown as Etisalat
      data: { color: "!#123456" },
    }]);
  });
});
