import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordShopView, sourceFromReferrer } from "./shopViews";

vi.mock("@/lib/analytics/consentClient", () => ({ isAnalyticsOptedOut: () => false }));

describe("recordShopView", () => {
  const fetchMock = vi.fn();
  const sentBodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

  beforeEach(() => {
    window.sessionStorage.clear();
    fetchMock.mockReset().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("A のあとに B を開くと、B に prevShopId: A を付けて送る（最初の A には付けない）", () => {
    recordShopView(1001, "map");
    recordShopView(1002, "map");
    expect(sentBodies()).toEqual([
      { shopId: 1001, source: "map" },
      { shopId: 1002, source: "map", prevShopId: 1001 },
    ]);
  });

  it("A→B→A→C: 開き直した A は送らず「最後」も変えないので、C には prevShopId: B", () => {
    recordShopView(1001, "map");
    recordShopView(1002, "map");
    recordShopView(1001, "map");
    recordShopView(1003, "search");
    expect(sentBodies()).toEqual([
      { shopId: 1001, source: "map" },
      { shopId: 1002, source: "map", prevShopId: 1001 },
      { shopId: 1003, source: "search", prevShopId: 1002 },
    ]);
  });

  it("sessionStorage が使えなくても、prevShopId なしで送る", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    recordShopView(1001, "map");
    recordShopView(1002, "map");
    expect(sentBodies()).toEqual([
      { shopId: 1001, source: "map" },
      { shopId: 1002, source: "map" },
    ]);
  });
});

const ORIGIN = "https://nicchyo.example";

describe("sourceFromReferrer", () => {
  it("同じサイトの検索ページから来たら search、地図から来たら map", () => {
    expect(sourceFromReferrer(`${ORIGIN}/search?q=いも`, ORIGIN)).toBe("search");
    expect(sourceFromReferrer(`${ORIGIN}/map?shop=001`, ORIGIN)).toBe("map");
  });

  it("前のページが無い・ほかのサイト・読めない値は direct（QR や共有リンクなど）", () => {
    expect(sourceFromReferrer("", ORIGIN)).toBe("direct");
    expect(sourceFromReferrer("https://example.com/search", ORIGIN)).toBe("direct");
    expect(sourceFromReferrer("not a url", ORIGIN)).toBe("direct");
  });
});
