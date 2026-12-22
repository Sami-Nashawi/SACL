import { describe, expect, it } from "vitest";
import { fmtDistance, fmtLength } from "@/lib/format";

describe("fmtDistance", () => {
  it("keeps metres under 1 km with existing precision", () => {
    expect(fmtDistance(6)).toBe("6.0 m");
    expect(fmtDistance(44.1)).toBe("44 m");
    expect(fmtDistance(999)).toBe("999 m");
  });
  it("uses km at and above 1 km, never five-digit metres", () => {
    expect(fmtDistance(1000)).toBe("1.0 km");
    expect(fmtDistance(51174)).toBe("51.2 km");
    expect(fmtLength(51174)).toBe("51.2 km");
  });
});
