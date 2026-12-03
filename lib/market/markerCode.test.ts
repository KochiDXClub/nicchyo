import { describe, expect, it } from "vitest";
import { formatMarkerCode } from "./markerCode";

describe("formatMarkerCode", () => {
  it("接頭語と 3 桁の番号を組み立てる", () => {
    expect(formatMarkerCode("su", 5)).toBe("su005");
    expect(formatMarkerCode("su", 299)).toBe("su299");
    expect(formatMarkerCode("su", 999)).toBe("su999");
  });
  it("接頭語が無い、番号が無い、範囲外のときは表示しない", () => {
    expect(formatMarkerCode(null, 5)).toBeNull();
    expect(formatMarkerCode("su", null)).toBeNull();
    expect(formatMarkerCode("su", 0)).toBeNull();
    expect(formatMarkerCode("su", 1000)).toBeNull();
    expect(formatMarkerCode("su", 1.5)).toBeNull();
  });
});
