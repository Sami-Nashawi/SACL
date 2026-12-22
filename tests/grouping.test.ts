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
    expect(groups.map((g) => g.label)).toEqual(["ETC_DUCT", "IRR_MAIN", "PW", "RD_EDGE"]); // utilities first, furniture last
    expect(groups.find((g) => g.label === "PW")?.color).toBe("#1e88e5");   // water blue
    expect(groups.find((g) => g.label === "ETC_DUCT")?.color).toBe("#8e44ad"); // telecom purple
    expect(groups.find((g) => g.label === "IRR_MAIN")?.color).toBe("#2e9e4f"); // irrigation green
    expect(groups.find((g) => g.label === "RD_EDGE")?.items[0].include).toBe(false); // road edge starts unticked
  });

  it("each drawing holding one utility layer still groups by file", () => {
    const lines = [line("IRR", "PIPE"), line("IRR", "PIPE", 358300), line("ET", "ET-DUCT"), line("SHEET", "RD_EDGE")];
    expect(autoGroupMode(lines)).toBe("file");
    const groups = groupLines(lines, "file");
    expect(groups.map((g) => g.label).sort()).toEqual(["ET", "IRR", "SHEET"]);
    expect(groups.find((g) => g.label === "IRR")?.color).toBe("#2e9e4f"); // colour guessed from the drawing name too
    expect(groups.find((g) => g.label === "SHEET")?.items[0].include).toBe(false);
  });

  it("bound-xref layer names are cleaned and the same layer in two drawings stays two kinds", () => {
    const lines = [
      line("WA-SE", "01.Xref_Utilities$0$1-Etisalat Future Duct"),
      line("WA-SE", "PW"),
      line("OTHER", "PW"),
    ];
    const groups = groupLines(lines, "layer");
    expect(groups.map((g) => g.label).sort()).toEqual(["Etisalat Future Duct", "PW · OTHER", "PW · WA-SE"].sort());
  });

  it("a generic layer name takes the drawing's name", () => {
    const groups = groupLines([line("IRR", "PIPE"), line("IRR", "VALVE")], "layer");
    expect(groups.map((g) => g.label).sort()).toEqual(["IRR", "VALVE"]);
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
});
