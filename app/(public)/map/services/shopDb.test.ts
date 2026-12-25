import { describe, expect, it, vi } from "vitest";
import { applyShopDelta, buildVendorProfiles, buildVendorShops, pruneInvisibleVendors, type VendorShopBaseRows } from "./shopDb";

const IMAGE_URL =
  "https://example.supabase.co/storage/v1/object/public/vendor-images/v1/product-p1.webp?v=1";

it("配置がなくても店舗プロフィールを返し、座標を捏造しない", () => {
  const base = baseRows({ assignments: [], locations: [] });
  const profiles = buildVendorProfiles(base, [], new Map([["v1", 1001]]));
  expect(profiles).toHaveLength(1);
  expect(profiles[0]).toMatchObject({ id: 1001, name: "山田農園", products: ["トマト", "きゅうり"] });
  expect(profiles[0]).not.toHaveProperty("lat");
  expect(profiles[0]).not.toHaveProperty("lng");
  expect(profiles[0]).not.toHaveProperty("position");
  expect(buildVendorShops(base, [], { stableIds: true })).toEqual([]);
});

it("固定 ID の店舗は座標が未登録なら地図に出さない", () => {
  const base = baseRows();
  base.vendors[0].public_shop_id = 1001;
  base.locations[0].latitude = null;
  expect(buildVendorProfiles(base, [], new Map([["v1", 1001]]))).toHaveLength(1);
  expect(buildVendorShops(base, [], { stableIds: true })).toEqual([]);
});

it("出店しない日は今日以降だけを昇順で渡し、無ければ持たせない", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T03:00:00+09:00"));
  try {
    const profileWith = (closed_dates: string[] | null) =>
      buildVendorProfiles(baseRows({ vendors: [{ ...baseRows().vendors[0], closed_dates }] }), [], new Map([["v1", 1001]]))[0];
    expect(profileWith(["2026-12-20", "2026-11-29", "2026-12-06"]).closedDates).toEqual(["2026-12-06", "2026-12-20"]);
    expect(profileWith(["2026-11-29"]).closedDates).toBeUndefined();
    expect(profileWith(null).closedDates).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

function baseRows(overrides: Partial<VendorShopBaseRows> = {}): VendorShopBaseRows {
  return {
    areas: [],
    vendors: [
      {
        id: "v1",
        shop_name: "山田農園",
        strength: null,
        style: null,
        style_tags: null,
        category_id: null,
        categories: null,
        payment_methods: null,
        rain_policy: null,
        schedule: null,
        shop_image_url: null,
        shop_image_kind: null,
        sns_instagram: null,
        sns_x: null,
        sns_hp: null,
        business_hours_start: null,
        introduction: null,
        business_hours_end: null,
        closed_dates: null,
      },
    ],
    ownerProfiles: [],
    categories: [],
    products: [
      { id: "p1", vendor_id: "v1", name: "トマト", image_url: null, sort_order: 1, price: 300 },
      { id: "p2", vendor_id: "v1", name: "きゅうり", image_url: null, sort_order: 2, price: null },
    ],
    locations: [{ id: "l1", store_number: 12, latitude: 33.56, longitude: 133.53, district: "三丁目" }],
    assignments: [{ vendor_id: "v1", location_id: "l1", market_date: "2026-10-11" }],
    ...overrides,
  };
}

describe("buildVendorShops", () => {
  it("店舗写真の種類（普通／全周）を images.mainKind に渡し、未設定は普通の写真にする", () => {
    const withKind = (kind: string | null) =>
      buildVendorShops(
        baseRows({
          vendors: [{ ...baseRows().vendors[0], shop_image_url: IMAGE_URL, shop_image_kind: kind }],
        }),
        []
      )[0].images;

    expect(withKind("panorama")).toEqual({ main: IMAGE_URL, mainKind: "panorama" });
    expect(withKind("normal")).toEqual({ main: IMAGE_URL, mainKind: "normal" });
    expect(withKind(null)).toEqual({ main: IMAGE_URL, mainKind: "normal" });
  });

  it("products テーブルの商品の写真を、商品名と組にしてバナーへ渡す", () => {
    const [shop] = buildVendorShops(
      baseRows({
        products: [
          { id: "p44", vendor_id: "v1", name: "トマト", image_url: IMAGE_URL, sort_order: 1, price: 300 },
          { id: "p45", vendor_id: "v1", name: "きゅうり", image_url: null, sort_order: 2, price: null },
        ],
      }),
      []
    );

    expect(shop.products).toEqual(["トマト", "きゅうり"]);
    // 写真の無い商品は持たせない（バナーは「画像」の枠を出す）
    expect(shop.productDetails).toEqual([{ name: "トマト", imageUrl: IMAGE_URL }]);
  });

  it("主な商品は sort_order の順で、一覧に出さない行（sort_order が null）は外す。値段も行から渡す", () => {
    const [shop] = buildVendorShops(
      baseRows({
        products: [
          { id: "p2", vendor_id: "v1", name: "きゅうり", image_url: null, sort_order: 2, price: null },
          { id: "p3", vendor_id: "v1", name: "今週だけの写真", image_url: IMAGE_URL, sort_order: null, price: null },
          { id: "p1", vendor_id: "v1", name: "トマト", image_url: null, sort_order: 1, price: 300 },
        ],
      }),
      []
    );

    expect(shop.products).toEqual(["トマト", "きゅうり"]);
    expect(shop.productPrices).toEqual({ トマト: 300, きゅうり: null });
  });

  it("写真のある商品が1つも無ければ productDetails を持たせない", () => {
    const [shop] = buildVendorShops(
      baseRows({ products: [{ id: "p58", vendor_id: "v1", name: "トマト", image_url: null, sort_order: 1, price: null }] }),
      []
    );

    expect(shop.productDetails).toBeUndefined();
  });

  it("他の店舗の商品の写真は混ぜない", () => {
    const [shop] = buildVendorShops(
      baseRows({ products: [{ id: "p9", vendor_id: "v2", name: "トマト", image_url: IMAGE_URL, sort_order: 1, price: null }] }),
      []
    );

    expect(shop.productDetails).toBeUndefined();
  });
});

describe("公開店舗の固定ID", () => {
  it("場所を移動しても店舗のIDは変わらず、場所番号は変わる", () => {
    const first = baseRows(); first.vendors[0].public_shop_id = 1001;
    const moved = { ...first, locations: [{ ...first.locations[0], store_number: 13 }] };
    expect(buildVendorShops(first, [], { stableIds: true })[0]).toMatchObject({ id: 1001, position: 12 });
    expect(buildVendorShops(moved, [], { stableIds: true })[0]).toMatchObject({ id: 1001, position: 13 });
  });
  it("固定IDを持たない店舗を旧場所番号で代用しない", () => {
    expect(buildVendorShops(baseRows(), [], { stableIds: true })).toEqual([]);
  });
  it("同じ場所には最新の店舗だけを表示する", () => {
    const base = baseRows();
    base.vendors = [{ ...base.vendors[0], public_shop_id: 1001 }, { ...base.vendors[0], id: "v2", public_shop_id: 1002 }];
    base.assignments.push({ vendor_id: "v2", location_id: "l1", market_date: "2026-11-01" });
    expect(buildVendorShops(base, [], { stableIds: true }).map((shop) => shop.id)).toEqual([1002]);
  });
});

describe("applyShopDelta", () => {
  const vendor = (id: string, shopName: string) => ({ ...baseRows().vendors[0], id, shop_name: shopName });
  const product = (id: string, name: string, imageUrl: string | null = null) => ({
    id,
    vendor_id: "v1",
    name,
    image_url: imageUrl,
    sort_order: null,
    price: null,
  });
  const empty = { vendors: [], products: [], deletedProductIds: [], visibleVendorCount: 0 };

  it("差分が空なら、元のデータをそのまま返す", () => {
    const base = baseRows();
    expect(applyShopDelta(base, empty)).toBe(base);
  });

  it("変わった商品は id で置き換え、新しい商品は足す", () => {
    const base = baseRows({ products: [product("p1", "トマト"), product("p2", "きゅうり")] });
    const merged = applyShopDelta(base, { ...empty, products: [product("p1", "トマト", IMAGE_URL), product("p3", "なす")] });

    expect(merged.products).toEqual([product("p1", "トマト", IMAGE_URL), product("p2", "きゅうり"), product("p3", "なす")]);
    // 元のデータは書き換えない(キャッシュの中身を汚さない)
    expect(base.products[0].image_url).toBeNull();
  });

  it("消えた商品は外す。同じ差分に変更があっても、消した方を優先する", () => {
    const base = baseRows({ products: [product("p1", "トマト"), product("p2", "きゅうり")] });
    const merged = applyShopDelta(base, { ...empty, products: [product("p1", "トマト", IMAGE_URL)], deletedProductIds: ["p1"] });

    expect(merged.products).toEqual([product("p2", "きゅうり")]);
  });

  it("変わった店舗は id で置き換え、新しい店舗は足す", () => {
    const base = baseRows({ vendors: [vendor("v1", "山田農園")] });
    const merged = applyShopDelta(base, { ...empty, vendors: [vendor("v1", "山田農園本店"), vendor("v2", "佐藤商店")] });

    expect(merged.vendors.map((row) => [row.id, row.shop_name])).toEqual([
      ["v1", "山田農園本店"],
      ["v2", "佐藤商店"],
    ]);
  });

  it("同じ差分を二度重ねても結果は同じ(取得の余裕で重なっても害がない)", () => {
    const base = baseRows({ products: [product("p1", "トマト")] });
    const delta = { ...empty, products: [product("p1", "トマト", IMAGE_URL)], deletedProductIds: ["p9"] };

    expect(applyShopDelta(applyShopDelta(base, delta), delta)).toEqual(applyShopDelta(base, delta));
  });
});

describe("pruneInvisibleVendors", () => {
  const vendor = (id: string) => ({ ...baseRows().vendors[0], id });
  const product = (id: string, vendorId: string) => ({ id, vendor_id: vendorId, name: id, image_url: null, sort_order: null, price: null });

  it("来訪者に見えなくなった店舗と、その商品を外す。元のデータは変えない", () => {
    const base = baseRows({
      vendors: [vendor("v1"), vendor("v2")],
      products: [product("p1", "v1"), product("p2", "v2")],
    });

    const pruned = pruneInvisibleVendors(base, new Set(["v1"]));

    expect(pruned.vendors.map((row) => row.id)).toEqual(["v1"]);
    expect(pruned.products.map((row) => row.id)).toEqual(["p1"]);
    expect(base.vendors).toHaveLength(2);
  });

  it("外す店舗が無ければ、元のデータをそのまま返す", () => {
    const base = baseRows({ vendors: [vendor("v1")] });
    expect(pruneInvisibleVendors(base, new Set(["v1", "v9"]))).toBe(base);
  });
});

 it("カテゴリ一覧の最新名を古い店舗JOINより優先する", () => {
  const base = baseRows();
  base.vendors[0].category_id = "c1";
  base.vendors[0].categories = { name: "食材" };
  base.categories = [{ id: "c1", name: "野菜・果物" }];
  expect(buildVendorShops(base, [])[0]).toMatchObject({ category: "野菜・果物", categoryId: "c1" });
 });
