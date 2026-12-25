import { describe, expect, it } from "vitest";
import { setPrimaryRoadMarket, toggleRoadMarket } from "./roadMarkets";

describe("toggleRoadMarket", () => {
  it("市を足すと使う市に入る（主は変わらない）", () => {
    expect(toggleRoadMarket({ marketId: "a", marketIds: ["a"] }, "b", true, "a")).toEqual({ marketIds: ["a", "b"], marketId: "a" });
  });

  it("主の市を外すと残りの先頭が主になる", () => {
    expect(toggleRoadMarket({ marketId: "a", marketIds: ["a", "b"] }, "a", false, "a")).toEqual({ marketIds: ["b"], marketId: "b" });
  });

  it("最後の1つは外せない", () => {
    expect(toggleRoadMarket({ marketId: "a", marketIds: ["a"] }, "a", false, "a")).toBeNull();
  });
});

describe("setPrimaryRoadMarket", () => {
  it("新しい主の市は使う市にも入る", () => {
    expect(setPrimaryRoadMarket({ marketId: "a", marketIds: ["a"] }, "c", "a")).toEqual({ marketIds: ["a", "c"], marketId: "c" });
  });
});
