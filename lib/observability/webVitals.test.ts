import { describe, expect, it } from "vitest";
import { formatWebVitalValue, parseWebVitalsReport, rateWebVital } from "./webVitals";

describe("rateWebVital", () => {
  it("Google の閾値で良好・改善が必要・不良を分ける", () => {
    expect(rateWebVital("LCP", 2500)).toBe("good");
    expect(rateWebVital("LCP", 2501)).toBe("needs-improvement");
    expect(rateWebVital("LCP", 4000)).toBe("needs-improvement");
    expect(rateWebVital("LCP", 4001)).toBe("poor");
    expect(rateWebVital("CLS", 0.1)).toBe("good");
    expect(rateWebVital("CLS", 0.26)).toBe("poor");
  });
});

describe("parseWebVitalsReport", () => {
  it("クエリを外したパスと、範囲内の値だけを残す", () => {
    const report = parseWebVitalsReport({
      path: "/map?q=個人の名前&x=1",
      values: { LCP: 1200.5, CLS: 0.02, INP: 99999, FCP: "1000", TTFB: -1 },
    });
    expect(report).toEqual({ path: "/map", values: { LCP: 1200.5, CLS: 0.02 } });
  });

  it("トークン入りのパス（/claim・/join）は null にする", () => {
    expect(parseWebVitalsReport({ path: "/claim/abc", values: { LCP: 1 } })).toBeNull();
    expect(parseWebVitalsReport({ path: "/en/join/abc", values: { LCP: 1 } })).toBeNull();
  });

  it("API のパスと、形の違う入力は null", () => {
    expect(parseWebVitalsReport({ path: "/api/x", values: { LCP: 1 } })).toBeNull();
    expect(parseWebVitalsReport({ path: "map", values: { LCP: 1 } })).toBeNull();
    expect(parseWebVitalsReport({ path: "/map" })).toBeNull();
    expect(parseWebVitalsReport(null)).toBeNull();
  });
});

describe("formatWebVitalValue", () => {
  it("ms は整数、CLS は小数第 3 位", () => {
    expect(formatWebVitalValue("LCP", 1234.6)).toBe("1,235 ms");
    expect(formatWebVitalValue("CLS", 0.0456)).toBe("0.046");
  });
});
