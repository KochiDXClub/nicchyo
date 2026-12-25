import { describe, expect, it } from "vitest";
import { diffRoadMarkets, withPrimaryMarket } from "./roadMarkets";

describe("withPrimaryMarket", () => {
  it("主の市を必ず含め、重複を除いて並べる", () => {
    expect(withPrimaryMarket("b", ["c", "a", "b"])).toEqual(["a", "b", "c"]);
    expect(withPrimaryMarket("z", [])).toEqual(["z"]);
    expect(withPrimaryMarket(null, ["a"])).toEqual(["a"]);
  });
});

describe("diffRoadMarkets", () => {
  const current = [
    { road_id: "r1", market_id: "a" },
    { road_id: "r1", market_id: "b" },
    { road_id: "r2", market_id: "a" },
  ];

  it("希望に無い対応は外し、足りない対応は足す", () => {
    const diff = diffRoadMarkets(current, [{ roadId: "r1", marketIds: ["a", "c"] }]);
    expect(diff.toRemove).toEqual([{ road_id: "r1", market_id: "b" }]);
    expect(diff.toAdd).toEqual([{ road_id: "r1", market_id: "c" }]);
  });

  it("希望の一覧を送っていない道には触らない", () => {
    const diff = diffRoadMarkets(current, [{ roadId: "r1", marketIds: ["a"] }]);
    expect(diff.toRemove.map((p) => p.road_id)).toEqual(["r1"]);
    expect(diff.toAdd).toEqual([]);
  });

  it("変化が無ければ何もしない", () => {
    expect(diffRoadMarkets(current, [{ roadId: "r2", marketIds: ["a"] }])).toEqual({ toAdd: [], toRemove: [] });
  });
});
