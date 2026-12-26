// Grouping upload lines into kinds: utilities separated by layer inside an xref must stay separate.
import { describe, expect, it } from "vitest";
import { autoGroupMode, groupLines, isNonUtilityLayer } from "@/lib/grouping";
import type { SourceLine } from "@/lib/drawing";

const line = (source: string, layer: string, e = 358000): SourceLine => ({
  name: layer, layer, source, pts: [{ e, n: 2799000 }, { e: e + 100, n: 2799000 }],
});

describe("auto grouping", () => {
  it("a combined-utilities xref (utilities in layers) groups by layer, not by file", () => {
    const lines = [line("UTIL", "PW"), line("UTIL", "ETC_DUCT"), line("UTIL", "IRR_MAIN"), line("SHEET", "RD_EDGE")];
    expect(autoGroupMode(lines)).toBe("layer");
    const groups = groupLines(lines, "layer");
    expect(groups.map((g) => g.label)).toEqual(["Etisalat", "Water", "Irrigation", "RD_EDGE"]); // clean utility names, furniture last
    expect(groups.find((g) => g.label === "Water")?.color).toBe("#1565c0");   // water blue
    expect(groups.find((g) => g.label === "Etisalat")?.color).toBe("#7b1fa2"); // Etisalat purple
    expect(groups.find((g) => g.label === "Irrigation")?.color).toBe("#2e7d32"); // irrigation green
    expect(groups.find((g) => g.label === "RD_EDGE")?.items[0].include).toBe(false); // road edge starts unticked
  });

  it("each drawing holding one utility layer still groups by file", () => {
    const lines = [line("IRR", "PIPE"), line("IRR", "PIPE", 358300), line("ET", "ET-DUCT"), line("SHEET", "RD_EDGE")];
    expect(autoGroupMode(lines)).toBe("file");
    const groups = groupLines(lines, "file");
    expect(groups.map((g) => g.label).sort()).toEqual(["Etisalat", "Irrigation", "SHEET"]);
    expect(groups.find((g) => g.label === "Irrigation")?.color).toBe("#2e7d32"); // category read from the drawing name too
    expect(groups.find((g) => g.label === "SHEET")?.items[0].include).toBe(false);
  });

  it("bound-xref layers merge into clean categories across drawings", () => {
    const lines = [
      line("WA-SE", "01.Xref_Utilities$0$1-Etisalat Future Duct"),
      line("WA-SE", "PW"),
      line("OTHER", "PW"),
    ];
    const groups = groupLines(lines, "layer");
    expect(groups.map((g) => g.label).sort()).toEqual(["Etisalat (Proposed)", "Water"]); // future duct is its own proposed kind; both PW layers are one Water kind
    expect(groups.find((g) => g.label === "Water")?.items).toHaveLength(2);
  });

  it("AN-GS mixed-source layers group by keyword, unmapped ones stay separate (not Gas)", () => {
    const groups = groupLines([
      line("C057_UTILITIES_ONLY", "AN-GS INT"), line("C057_UTILITIES_ONLY", "AN-GS EGPC-GASPIPE"),
      line("C057_UTILITIES_ONLY", "AN-GS FENCE"), line("ET", "TEXT"),
    ], "layer");
    expect(groups.map((g) => g.label).sort()).toEqual(["AN-GS FENCE", "AN-GS INT", "Gas", "TEXT"]);
    expect(groups.find((g) => g.label === "AN-GS FENCE")?.items[0].include).toBe(false);
    expect(groups.find((g) => g.label === "TEXT")?.items[0].include).toBe(false); // furniture inside a utility drawing stays unticked
  });

  it("proposed/future work is its own tickable kind per utility, ticked by default (never forced off)", () => {
    const groups = groupLines([
      line("DU", "DU DU DUCT"), line("DU", "DU_PRO_JRC_BOX", 358100),
      line("SWD", "SWD Proposed Drainage Line", 358200), line("SWD", "SWD Gully", 358300),
      line("WA-SE", "Etisalat Future Duct", 358400), line("ET", "ET etisalat DUCT", 358500),
    ], "layer");
    expect(groups.map((g) => g.label).sort()).toEqual(
      ["DU", "DU (Proposed)", "Etisalat", "Etisalat (Proposed)", "Storm Water", "Storm Water (Proposed)"]);
    // Everything starts ticked — unticking proposed work is the admin's choice.
    expect(groups.every((g) => g.items.every((i) => i.include))).toBe(true);
    // Unticking a proposed kind excludes exactly its lines, nothing else.
    const kept = groups.filter((g) => !g.proposed).flatMap((g) => g.items);
    expect(kept).toHaveLength(3);
    expect(groups.find((g) => g.label === "DU (Proposed)")?.color).toBe(groups.find((g) => g.label === "DU")?.color);
  });

  it("generic layers take the drawing's utility category", () => {
    const groups = groupLines([line("IRR", "PIPE"), line("IRR", "VALVE")], "layer");
    expect(groups.map((g) => g.label)).toEqual(["Irrigation"]); // PIPE and VALVE in the IRR drawing are both Irrigation
  });
});

describe("non-utility layers", () => {
  it("recognises drawing furniture by whole word", () => {
    for (const l of ["RD_EDGE", "PLOT_BOUNDARY", "TEXT", "DIMENSIONS", "TITLE_FRAME", "EXISTING_ROAD"]) expect(isNonUtilityLayer(l)).toBe(true);
  });
  it("a utility word wins over furniture words", () => {
    expect(isNonUtilityLayer("ROAD_CROSSING_PW")).toBe(false);
    expect(isNonUtilityLayer("ETC_DUCT")).toBe(false);
    expect(isNonUtilityLayer("SOMETHING_UNKNOWN")).toBe(false); // unknown layers stay ticked: never lose a utility silently
  });
  it("furniture inside a utility drawing is still furniture (bare prefix does not save it)", () => {
    for (const l of ["ST Defpoints", "ST CDM_Road_Name", "ST IDS_EARTH ROAD", "ST Ser-STL-CIRC-TEXT", "ST Level 37",
      "EL-SE Concrete_Barrier", "AN-GS COMPOUNDWALL", "AN-GS ROADUPSTANDKERB", "AN-GS BUILD-TEMPORARYSHED", "AN-GS CABIN"])
      expect(isNonUtilityLayer(l), l).toBe(true);
    expect(isNonUtilityLayer("ST STREET LIGHTING CABLE")).toBe(false);
    expect(isNonUtilityLayer("ST Ser STL Pole 16.0m")).toBe(false);
  });
});
