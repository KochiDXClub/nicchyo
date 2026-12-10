import { describe, expect, it } from "vitest";
import { buildMetricSummaries, buildPathTable, recentDateRange } from "./webVitalsSummary";

describe("buildMetricSummaries", () => {
  it("指標の順に並べ、データの無い指標は p75 を null にする", () => {
    const result = buildMetricSummaries([
      { metric: "CLS", samples: 10, estimated: 100, p75: 0.3 },
      { metric: "LCP", samples: 12, estimated: 120, p75: 2000 },
    ]);
    expect(result.map((row) => row.metric)).toEqual(["LCP", "INP", "FCP", "TTFB", "CLS"]);
    expect(result[0]).toEqual({ metric: "LCP", samples: 12, estimated: 120, p75: 2000, rating: "good" });
    expect(result[1]).toEqual({ metric: "INP", samples: 0, estimated: 0, p75: null, rating: null });
    expect(result[4]).toEqual({ metric: "CLS", samples: 10, estimated: 100, p75: 0.3, rating: "poor" });
  });
});

describe("buildPathTable", () => {
  it("パスごとに指標を束ね、表示の多い順に並べる", () => {
    const table = buildPathTable([
      { path: "/shops/1001", metric: "LCP", samples: 5, estimated: 50, p75: 3000 },
      { path: "/map", metric: "LCP", samples: 20, estimated: 200, p75: 1500 },
      { path: "/map", metric: "CLS", samples: 18, estimated: 180, p75: 0.05 },
      { path: "/map", metric: "INP", samples: 0, estimated: 0, p75: Number.NaN },
    ]);
    expect(table.map((row) => row.path)).toEqual(["/map", "/shops/1001"]);
    expect(table[0].samples).toBe(20);
    expect(table[0].estimated).toBe(200);
    expect(table[0].values.LCP).toEqual({ p75: 1500, samples: 20, estimated: 200, rating: "good" });
    expect(table[0].values.INP).toBeUndefined();
    expect(table[1].values.LCP?.rating).toBe("needs-improvement");
  });
});

describe("recentDateRange", () => {
  it("今日を含む直近の日数を返す", () => {
    expect(recentDateRange("2026-12-08", 7)).toEqual({ from: "2026-12-02", to: "2026-12-08" });
    expect(recentDateRange("2026-12-08", 1)).toEqual({ from: "2026-12-08", to: "2026-12-08" });
  });
});
