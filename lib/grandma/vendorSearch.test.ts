import { beforeEach, describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import {
  summarizeShops,
  sortShopIdsByDistance,
  fetchCandidateVendorIds,
  fetchShopsByVendorIds,
  rankAreaVendorIds,
  fetchAreaShops,
  fetchSeasonalProductContext,
  fetchShopByName,
  fetchShopByPublicId,
} from "./vendorSearch";
import type { Shop } from "@/app/(public)/map/data/shops";

// 公開設定と地図の配置は、テストごとに切り替える。既定は公開切り替え前
const publicState = vi.hoisted(() => ({
  enabled: false,
  placed: [] as Array<{ id: number; vendorId: string; position: number; lat: number; lng: number; chome: string | null }>,
  // 来訪者に出してよい店のプロフィール（非公開の市にだけいる店は入らない）
  profiles: [] as Array<{ id: number; vendorId: string }>,
}));
vi.mock("@/lib/market-schedule/rollout.server", () => ({ readPublicScheduleRollout: async () => publicState.enabled }));
const fetchPublicShopData = vi.hoisted(() => vi.fn());
vi.mock("@/app/(public)/map/services/shopCache", () => ({ fetchPublicShopData }));
beforeEach(() => {
  fetchPublicShopData.mockReset();
  fetchPublicShopData.mockImplementation(async () => ({ shops: publicState.placed, profiles: publicState.profiles }));
});

/**
 * テーブル名・RPC名ごとに決まった行を返す supabase の代役。絞り込み条件は見ない。
 * calls を渡すと、テーブルごとに呼ばれたメソッドと引数を記録する（絞り込みが付いているかの確認用）
 */
function fakeSupabase(
  tables: Record<string, unknown[]>,
  rpcs: Record<string, unknown[]> = {},
  calls?: Array<{ table: string; method: string; args: unknown[] }>
) {
  const query = (data: unknown[], table = "") => {
    const q: Record<string, unknown> = {};
    let rows = data;
    for (const method of ["select", "in", "eq", "gt", "order", "ilike", "or", "limit", "returns"]) {
      q[method] = (...args: unknown[]) => {
        calls?.push({ table, method, args });
        // in(列, 値) だけは効かせる（どの店の行を取りに行ったかで結果が変わるテストのため）
        if (method === "in") {
          const [column, values] = args as [string, unknown[]];
          rows = rows.filter((row) => !(column in (row as object)) || values.includes((row as Record<string, unknown>)[column]));
        }
        return q;
      };
    }
    q.then = (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
      resolve({ data: rows, error: null });
    return q;
  };
  return {
    from: (table: string) => query(tables[table] ?? [], table),
    rpc: (name: string, args: unknown) => {
      calls?.push({ table: name, method: "rpc", args: [args] });
      return query(rpcs[name] ?? []);
    },
  } as unknown as SupabaseClient<Database>;
}

const makeShop = (overrides: Partial<Shop> & { id: number }): Shop => ({
  vendorId: `vendor-${overrides.id}`,
  name: `店舗${overrides.id}`,
  ownerName: "",
  category: "野菜",
  products: [],
  description: "",
  position: overrides.id,
  lat: 33.565,
  lng: 133.531,
  schedule: "",
  paymentMethods: [],
  ...overrides,
});

describe("summarizeShops", () => {
  it("空配列は '該当なし' を返す", () => {
    expect(summarizeShops([])).toBe("該当なし");
  });

  it("店舗情報を1行ずつ返す", () => {
    const shops = [makeShop({ id: 1, name: "山田青果", category: "野菜", products: ["トマト", "きゅうり"] })];
    const result = summarizeShops(shops);
    expect(result).toContain("id:1");
    expect(result).toContain("name:山田青果");
    expect(result).toContain("category:野菜");
    expect(result).toContain("products:トマト / きゅうり");
  });

  it("6件を超える場合は最初の6件のみ返す（デフォルト上限）", () => {
    const shops = Array.from({ length: 10 }, (_, i) => makeShop({ id: i + 1 }));
    const result = summarizeShops(shops);
    const lines = result.split("\n");
    expect(lines.length).toBe(6);
  });

  it("limit を渡すとその件数まで返す（おさんぽプランのベクトル候補10件など）", () => {
    const shops = Array.from({ length: 12 }, (_, i) => makeShop({ id: i + 1 }));
    const result = summarizeShops(shops, 10);
    const lines = result.split("\n");
    expect(lines.length).toBe(10);
    expect(lines[9]).toContain("id:10");
  });

  it("shopStrengthがあれば含む", () => {
    const shops = [makeShop({ id: 1, shopStrength: "新鮮な朝採り野菜" })];
    expect(summarizeShops(shops)).toContain("strength:新鮮な朝採り野菜");
  });

  it("scheduleがあれば含む", () => {
    const shops = [makeShop({ id: 1, schedule: "毎週日曜" })];
    expect(summarizeShops(shops)).toContain("schedule:毎週日曜");
  });
});

describe("sortShopIdsByDistance", () => {
  const shops = [
    makeShop({ id: 1, lat: 33.565, lng: 133.531 }),
    makeShop({ id: 2, lat: 33.570, lng: 133.535 }),
    makeShop({ id: 3, lat: 33.560, lng: 133.528 }),
  ];

  it("locationがnullのときは元の順序を返す", () => {
    expect(sortShopIdsByDistance([1, 2, 3], shops, null)).toEqual([1, 2, 3]);
  });

  it("近い店舗から順に並び替える", () => {
    const location = { lat: 33.565, lng: 133.531 }; // id:1 と同じ座標
    const sorted = sortShopIdsByDistance([1, 2, 3], shops, location);
    expect(sorted[0]).toBe(1);
  });

  it("shop一覧に存在しないidはInfinityとして末尾になる", () => {
    const location = { lat: 33.565, lng: 133.531 };
    const sorted = sortShopIdsByDistance([999, 1], shops, location);
    expect(sorted[sorted.length - 1]).toBe(999);
  });

  it("空配列は空配列を返す", () => {
    expect(sortShopIdsByDistance([], shops, { lat: 33.565, lng: 133.531 })).toEqual([]);
  });
});

// 店の候補が関連度順でなく店番順になっていた（#862）
describe("fetchCandidateVendorIds", () => {
  it("季節の候補で上限が埋まっても、ベクトル検索で意味の近い店を先頭に残す", async () => {
    const seasonalVendorIds = Array.from({ length: 12 }, (_, i) => `seasonal-${i}`);
    const supabase = fakeSupabase(
      {},
      {
        match_vendor_embeddings: [
          { vendor_id: "vector-best", similarity: 0.8 },
          { vendor_id: "vector-second", similarity: 0.6 },
        ],
      }
    );

    const { vendorIds: ids } = await fetchCandidateVendorIds(supabase, [], null, [0.1], seasonalVendorIds);

    expect(ids.slice(0, 2)).toEqual(["vector-best", "vector-second"]);
    expect(ids).toHaveLength(12);
  });

  it("ベクトル検索と重なる季節・キーワードの店は二重に数えない", async () => {
    const supabase = fakeSupabase(
      { vendors: [{ id: "keyword-1" }, { id: "vector-best" }] },
      { match_vendor_embeddings: [{ vendor_id: "vector-best", similarity: 0.8 }] }
    );

    const { vendorIds: ids } = await fetchCandidateVendorIds(supabase, ["野菜"], null, [0.1], ["vector-best", "seasonal-1"]);

    expect(ids[0]).toBe("vector-best");
    expect(ids.filter((id) => id === "vector-best")).toHaveLength(1);
    expect(ids).toEqual(expect.arrayContaining(["seasonal-1", "keyword-1"]));
  });

  it("類似度が低くても、順位の高い店を候補に入れる。類似度だけの店は、代わりのおすすめには出さない", async () => {
    const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
    const supabase = fakeSupabase(
      {},
      { match_vendor_embeddings: [{ vendor_id: "close", similarity: 0.5 }, { vendor_id: "sweet", similarity: 0.32 }] },
      calls
    );

    const result = await fetchCandidateVendorIds(supabase, [], null, [0.1]);

    expect(result.vendorIds).toEqual(["close", "sweet"]);
    expect([...result.confidentVendorIds]).toEqual([]);
    expect(calls.find((call) => call.method === "rpc")?.args[0]).toMatchObject({ match_threshold: 0 });
  });

  it("質問の語が商品名に出てくる店を、類似度だけの店より先に置く", async () => {
    const supabase = fakeSupabase(
      { products: [{ vendor_id: "sells-it" }] },
      { match_vendor_embeddings: [{ vendor_id: "similar", similarity: 0.6 }, { vendor_id: "sells-it", similarity: 0.3 }] }
    );

    const result = await fetchCandidateVendorIds(supabase, ["包丁"], null, [0.1]);

    expect(result.vendorIds).toEqual(["sells-it", "similar"]);
    expect(result.hasNamedMatch).toBe(true);
  });

  // 「使える」が「気負わず使えるのがえい」に当たり、充電器の質問にお箸の店がおすすめとして出ていた
  it("説明文だけに語が出てくる店は候補に入れるが、代わりのおすすめには出さない", async () => {
    const supabase = fakeSupabase({ vendors: [{ id: "mentions-it", shop_name: "お箸の店" }] });

    const result = await fetchCandidateVendorIds(supabase, ["使える"], null, null, ["seasonal"]);

    expect(result.vendorIds).toEqual(["seasonal", "mentions-it"]);
    expect([...result.confidentVendorIds]).toEqual(["seasonal"]);
    expect(result.hasNamedMatch).toBe(false);
  });

  it("相談の対象の店の名前が当たっただけでは、お店を探す質問とみなさない", async () => {
    const supabase = fakeSupabase({ vendors: [{ id: "target", shop_name: "久保のお店" }] });

    expect((await fetchCandidateVendorIds(supabase, ["支払い"], "久保のお店", null)).hasNamedMatch).toBe(false);
    expect((await fetchCandidateVendorIds(supabase, ["久保"], "久保のお店", null)).hasNamedMatch).toBe(true);
  });

  it("ひらがなだけの語は、話し言葉の説明文（強み・スタイル）では探さない", async () => {
    const calls: Array<{ table: string; method: string; args: unknown[] }> = [];

    await fetchCandidateVendorIds(fakeSupabase({}, {}, calls), ["かご", "包丁"], null, null);

    const filters = calls.filter((call) => call.method === "or").map((call) => call.args[0]);
    expect(filters).toEqual([
      "shop_name.ilike.%かご%",
      "shop_name.ilike.%包丁%,strength.ilike.%包丁%,style.ilike.%包丁%",
    ]);
  });

  // プレビューで、上位の店がすべて「次の日曜の配置なし」で消え、どの質問でも候補が0件になっていた
  it("公開切り替え後は、地図に出ていない店を外してから上位を選ぶ", async () => {
    publicState.enabled = true;
    publicState.placed = [{ id: 1001, vendorId: "placed", position: 7, lat: 33.6, lng: 133.6, chome: "1丁目" }];
    try {
      const unplaced = Array.from({ length: 30 }, (_, i) => ({ vendor_id: `unplaced-${i}`, similarity: 0.6 }));
      const supabase = fakeSupabase(
        { products: unplaced },
        { match_vendor_embeddings: [...unplaced, { vendor_id: "placed", similarity: 0.3 }] }
      );

      const result = await fetchCandidateVendorIds(supabase, ["野菜"], null, [0.1], ["unplaced-1"]);

      expect(result.vendorIds).toEqual(["placed"]);
      expect(result.hasNamedMatch).toBe(false);
      expect(result.stats).toEqual({ embedded: 31, placed: 1 });
    } finally {
      publicState.enabled = false;
      publicState.placed = [];
    }
  });
});

describe("公開中の店舗データの使い回し", () => {
  it("同じリクエスト（同じクライアント）では1回だけ組み立て、次のリクエストでは組み立て直す", async () => {
    publicState.enabled = true;
    try {
      const first = fakeSupabase({});
      await fetchCandidateVendorIds(first, [], null, [0.1]);
      await fetchShopsByVendorIds(first, ["v-1"]);
      expect(fetchPublicShopData).toHaveBeenCalledTimes(1);

      await fetchCandidateVendorIds(fakeSupabase({}), [], null, [0.1]);
      expect(fetchPublicShopData).toHaveBeenCalledTimes(2);
    } finally {
      publicState.enabled = false;
    }
  });
});

describe("fetchShopsByVendorIds", () => {
  it("店番順に並べ替えず、渡された vendorIds の順（関連度順）で返す", async () => {
    const supabase = fakeSupabase({
      vendors: [
        { id: "v-small", shop_name: "店番の小さい店", public_shop_id: 1001 },
        { id: "v-large", shop_name: "意味の近い店", public_shop_id: 1002 },
      ],
      location_assignments: [
        { vendor_id: "v-small", location_id: "loc-5", market_date: "2026-11-01" },
        { vendor_id: "v-large", location_id: "loc-300", market_date: "2026-11-01" },
      ],
      market_locations: [
        { id: "loc-5", store_number: 5, latitude: 33.56, longitude: 133.53, district: "1丁目" },
        { id: "loc-300", store_number: 300, latitude: 33.56, longitude: 133.53, district: "5丁目" },
      ],
    });

    const shops = await fetchShopsByVendorIds(supabase, ["v-large", "v-small"]);

    expect(shops.map((shop) => shop.id)).toEqual([1002, 1001]);
  });
});

describe("fetchShopByPublicId", () => {
  it("公開切り替え前も店舗 ID で店を引き、場所の番号では引かない", async () => {
    const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
    const supabase = fakeSupabase({
      vendors: [{ id: "v-1", shop_name: "店", public_shop_id: 1001 }],
      location_assignments: [{ vendor_id: "v-1", location_id: "loc-5", market_date: "2026-11-01" }],
      market_locations: [{ id: "loc-5", store_number: 5, latitude: 33.56, longitude: 133.53, district: "1丁目" }],
    }, {}, calls);

    expect(await fetchShopByPublicId(supabase, 1001)).toMatchObject({ id: 1001, vendorId: "v-1", position: 5 });
    expect(calls).toContainEqual({ table: "vendors", method: "eq", args: ["public_shop_id", 1001] });
    expect(await fetchShopByPublicId(supabase, 5)).toBeNull();
  });
});

describe("fetchShopsByVendorIds（近況投稿）", () => {
  it("運営が非表示・削除にした投稿を AI に渡さないよう、公開中（status = active）の投稿だけを取る", async () => {
    const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
    const supabase = fakeSupabase({ vendors: [{ id: "v-1", shop_name: "店" }] }, {}, calls);

    await fetchShopsByVendorIds(supabase, ["v-1"]);

    const contentFilters = calls.filter((call) => call.table === "vendor_contents" && call.method === "eq");
    expect(contentFilters).toContainEqual({ table: "vendor_contents", method: "eq", args: ["status", "active"] });
  });
});

describe("fetchShopsByVendorIds（公開切り替え後）", () => {
  it("地図に配置されている店舗だけを、地図と同じ固定 ID・位置で返す", async () => {
    publicState.enabled = true;
    publicState.placed = [
      { id: 1001, vendorId: "v-placed", position: 7, lat: 33.6, lng: 133.6, chome: "1丁目" },
    ];
    try {
      const supabase = fakeSupabase({
        vendors: [
          { id: "v-placed", shop_name: "配置済み", public_shop_id: 1001 },
          { id: "v-unplaced", shop_name: "配置なし", public_shop_id: 1002 },
        ],
        // 旧配置が残っていても、地図に出ていない店舗は候補にしない
        location_assignments: [
          { vendor_id: "v-unplaced", location_id: "loc-9", market_date: "2026-11-01" },
        ],
        market_locations: [
          { id: "loc-9", store_number: 9, latitude: 33.5, longitude: 133.5, district: "2丁目" },
        ],
      });
      const shops = await fetchShopsByVendorIds(supabase, ["v-unplaced", "v-placed"]);
      expect(shops.map((shop) => shop.id)).toEqual([1001]);
      expect(shops[0]).toMatchObject({ lat: 33.6, lng: 133.6, position: 7 });
    } finally {
      publicState.enabled = false;
      publicState.placed = [];
    }
  });
});

describe("rankAreaVendorIds（「このへん」の相談で範囲の店だけを候補にする）", () => {
  it("質問で引けた店のうち範囲内のものを先に、残りは渡された順（近い順）で足す", () => {
    expect(rankAreaVendorIds(["a", "b", "c", "d"], ["x", "c", "y", "a"])).toEqual(["c", "a", "b", "d"]);
  });

  it("範囲の外の店は、質問で引けても入れない", () => {
    expect(rankAreaVendorIds(["a", "b"], ["x", "y"])).toEqual(["a", "b"]);
  });

  it("上限で切る", () => {
    expect(rankAreaVendorIds(["a", "b", "c"], ["c"], 2)).toEqual(["c", "a"]);
  });
});

describe("fetchAreaShops", () => {
  it("地図に出ていない店 ID は候補にしない", async () => {
    publicState.placed = [];
    const shops = await fetchAreaShops(fakeSupabase({ vendors: [] }), [1, 2], []);
    expect(shops).toEqual([]);
  });
});

// 非公開の市にだけ登録した店が、市を指定しない経路でにちよさんの回答の材料に入っていた（#1336）
describe("非公開の市にだけ登録した店（公開切り替え後）", () => {
  const withPublicState = async (run: () => Promise<void>) => {
    publicState.enabled = true;
    publicState.placed = [{ id: 1001, vendorId: "v-public", position: 7, lat: 33.6, lng: 133.6, chome: "1丁目" }];
    publicState.profiles = [{ id: 1001, vendorId: "v-public" }];
    try {
      await run();
    } finally {
      publicState.enabled = false;
      publicState.placed = [];
      publicState.profiles = [];
    }
  };

  it("季節の候補に、非公開の市にだけいる店の名前と商品を入れない", async () => {
    await withPublicState(async () => {
      const supabase = fakeSupabase({
        product_seasons: [{ product_id: "p-public", season_id: 1 }, { product_id: "p-hidden", season_id: 1 }],
        products: [
          { id: "p-public", vendor_id: "v-public", name: "文旦" },
          { id: "p-hidden", vendor_id: "v-hidden", name: "木曜市の新しょうが" },
        ],
        vendors: [
          { id: "v-public", shop_name: "日曜市の店" },
          { id: "v-hidden", shop_name: "木曜市だけの店" },
        ],
      });

      const rows = await fetchSeasonalProductContext(supabase, 1);

      expect(rows.map((row) => row.shopName)).toEqual(["日曜市の店"]);
      expect(JSON.stringify(rows)).not.toContain("木曜市");
    });
  });

  it("公開切り替え前は、季節の候補を市で絞らない", async () => {
    const supabase = fakeSupabase({
      product_seasons: [{ product_id: "p-1", season_id: 1 }],
      products: [{ id: "p-1", vendor_id: "v-1", name: "文旦" }],
      vendors: [{ id: "v-1", shop_name: "店" }],
    });
    expect(await fetchSeasonalProductContext(supabase, 1)).toHaveLength(1);
  });

  it("名前で探すと非公開の市の店が先に当たっても、公開中の同じ名前の店を返す", async () => {
    await withPublicState(async () => {
      const supabase = fakeSupabase({
        vendors: [
          // 名前の一致では非公開の市の店が先に返る
          { id: "v-hidden", shop_name: "山田青果（木曜）", public_shop_id: 1002 },
          { id: "v-public", shop_name: "山田青果", public_shop_id: 1001 },
        ],
      });

      const shop = await fetchShopByName(supabase, "山田青果");

      expect(shop?.vendorId).toBe("v-public");
      expect(shop?.id).toBe(1001);
    });
  });

  it("名前に当たる店がすべて出せない店なら、見つからない扱いにする", async () => {
    await withPublicState(async () => {
      const supabase = fakeSupabase({
        vendors: [{ id: "v-hidden", shop_name: "木曜市だけの店", public_shop_id: 1002 }],
      });
      expect(await fetchShopByName(supabase, "木曜市だけの店")).toBeNull();
    });
  });
});
