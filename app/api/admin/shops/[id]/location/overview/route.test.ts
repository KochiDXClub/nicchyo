import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const { auth, map } = vi.hoisted(() => ({ auth: vi.fn(), map: vi.fn() }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: auth }));
vi.mock("@/lib/supabase/anonClient", () => ({ createAnonClient: () => ({}) }));
vi.mock("@/lib/market/publicMarkets.server", () => ({ readPublicMarkets: async () => [{ id: "s", slug: "nichiyo" }] }));
vi.mock("@/lib/pageVisibility/server", () => ({ fetchEffectivePageVisibility: async () => ({}) }));
vi.mock("@/lib/pageVisibility/resolve", () => ({ resolvePageVisibility: () => ({ state: "public" }), toVisibilityRole: () => "guest" }));
vi.mock("@/app/(public)/map/services/shopCache", () => ({ fetchPublicShopData: map }));

const vendorId = "11111111-1111-4111-8111-111111111111";
const read = async () => GET(new Request("https://example.test"), { params: Promise.resolve({ id: vendorId }) });
const tables: Record<string, unknown> = {
  markets: [{ id: "s", name: "日曜市", marker_prefix: "su" }, { id: "t", name: "木曜市" }],
  market_areas: [{ id: "a", label: "七丁目" }],
  market_locations: [
    { id: "a", market_id: "s", store_number: 6, marker_no: 6, district: "六丁目" },
    { id: "b", market_id: "s", store_number: 298, marker_no: 298, area_id: "a" },
    { id: "c", market_id: "t", store_number: 9 },
  ],
  location_assignments: [
    ...["a", "b", "c"].map((location_id) => ({ location_id, market_date: "2026-11-06" })),
    { location_id: "a", market_date: "2026-10-01" },
  ],
  field_shop_locations: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ adminClient: { from(table: string) {
    const result = { data: tables[table], error: null };
    const query = {
      select: () => query, order: () => query, eq: () => query,
      range: () => result, maybeSingle: () => result, ...result,
    };
    return query;
  } } });
});

describe("現場登録の位置", () => {
  it("公開側が選んだピンを表示し、最新日の配置は市ごとに分ける。現場記録は補完しない", async () => {
    map.mockResolvedValue({ shops: [{ id: 298, vendorId, position: 298 }] });
    expect(await (await read()).json()).toMatchObject({
      placement: { status: "listed", href: "/map", labels: ["日曜市・七丁目・su298"] },
      current: { markerId: null },
      history: [
        { date: "2026-11-06", labels: ["日曜市・六丁目・su006", "日曜市・七丁目・su298"] },
        { date: "2026-11-06", labels: ["木曜市・出店位置 9"] },
      ],
    });
  });
  it("固定IDのときだけ店舗を開き、他の市のピンも返す", async () => {
    map.mockResolvedValue({ shops: [{ id: 1008, vendorId, position: 6, otherMarketLocations: [{ position: 9 }] }] });
    expect((await (await read()).json()).placement).toMatchObject({
      href: "/map?shop=1008", labels: ["日曜市・六丁目・su006", "木曜市・出店位置 9"],
    });
  });
  it("取得失敗と未掲載を区別し、履歴では補完しない", async () => {
    map.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ shops: [] });
    expect((await (await read()).json()).placement).toBeNull();
    expect((await (await read()).json()).placement.status).toBe("no-pin");
  });
  it("権限がなければ公開データも読まない", async () => {
    auth.mockResolvedValueOnce({ error: new Response(null, { status: 403 }) });
    expect((await read()).status).toBe(403);
    expect(map).not.toHaveBeenCalled();
  });
});
