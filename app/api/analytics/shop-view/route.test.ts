import { beforeEach, describe, expect, it, vi } from "vitest";

const publicVendor = vi.hoisted(() => vi.fn());
const collectionEnabled = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/collectionSettings.server", () => ({ isAnalyticsCollectionEnabled: collectionEnabled }));

const getUser = vi.fn();
const insertView = vi.fn();
const rpc = vi.fn();
/** 店番号 → 屋台、屋台に入った出店者、その出店者の配置。表ごとの返り値 */
let locations: { id: string }[] = [];
let assignmentsHere: { vendor_id: string }[] = [];
let assignmentsOfCandidates: { vendor_id: string; location_id: string; market_date: string }[] = [];
/** shop_members に、ログイン中のアカウントがその店舗のメンバーとして入っているか */
let isMember = false;
/** isMember とは別に、指定した出店者だけのメンバーにする（組の前のお店の判定を確かめる） */
let memberOf: string[] = [];
const rateLimited = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/security/requestGuards", () => ({ requireSameOrigin: () => ({ ok: true }) }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: rateLimited }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({ auth: { getUser: () => getUser() } }),
}));

/** select().eq() / select().in() のどちらでも、結果を返す（await できる） */
function query(result: unknown) {
  const chain = { eq: () => chain, in: () => chain, then: (resolve: (value: unknown) => void) => resolve(result) };
  return chain;
}

vi.mock("@/lib/supabase/adminClient", () => ({
  createAdminClient: () => {
    let assignmentCalls = 0;
    return {
      rpc: (fn: string, args: unknown) => rpc(fn, args),
      from: (table: string) => {
        if (table === "shop_page_views") return { insert: (row: unknown) => insertView(row) };
        if (table === "market_locations") return { select: () => query({ data: locations }) };
        if (table === "shop_members") {
          return { select: () => ({ eq: (_column: string, vendorId: string) => ({ eq: () => ({ maybeSingle: async () => ({ data: isMember || memberOf.includes(vendorId) ? { user_id: "u" } : null }) }) }) }) };
        }
        return {
          select: () => query({ data: assignmentCalls++ === 0 ? assignmentsHere : assignmentsOfCandidates }),
        };
      },
    };
  },
}));

vi.mock("@/lib/supabase/anonClient", () => ({ createAnonClient: () => ({ from: () => ({ select: () => ({ eq: (_column: string, shopId: number) => ({ maybeSingle: () => publicVendor(shopId) }) }) }) }) }));
import { MAX_PUBLIC_VENDOR_ID } from "@/lib/shops/identity";
import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/analytics/shop-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("POST /api/analytics/shop-view", () => {
  beforeEach(() => {
    publicVendor.mockReset().mockResolvedValue({ data: { id: "vendor-1" } });
    getUser.mockReset().mockResolvedValue({ data: { user: null } });
    insertView.mockReset().mockResolvedValue({ error: null });
    rpc.mockReset().mockResolvedValue({ error: null });
    collectionEnabled.mockReset().mockResolvedValue(true);
    rateLimited.mockReset().mockResolvedValue(null);
    isMember = false;
    memberOf = [];
    locations = [{ id: "loc-5" }];
    assignmentsHere = [{ vendor_id: "vendor-1" }];
    assignmentsOfCandidates = [{ vendor_id: "vendor-1", location_id: "loc-5", market_date: "2026-10-04" }];
  });

  it("店番号が範囲外・整数でなければ 400 で、何も書かない", async () => {
    for (const shopId of [0, MAX_PUBLIC_VENDOR_ID + 1, 1.5, "5"]) {
      expect((await post({ shopId, source: "map" })).status).toBe(400);
    }
    expect(insertView).not.toHaveBeenCalled();
  });

  it("固定IDは公開ポリシーを通る店舗だけに記録する", async () => {
    await post({ shopId: 1001, source: "map" });
    expect(insertView).toHaveBeenCalledWith({ vendor_id: "vendor-1", source: "map" });
    insertView.mockClear(); publicVendor.mockResolvedValue({ data: null });
    rpc.mockClear();
    await post({ shopId: 1002, source: "map" });
    expect(insertView).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("旧番号（001〜999）は店舗を指さないので記録しない", async () => {
    await post({ shopId: 5, source: "map" });
    expect(insertView).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("出店者が決まれば、流入元つきで1行書く", async () => {
    const res = await post({ shopId: 1005, source: "search" });
    expect(await res.json()).toEqual({ ok: true });
    expect(insertView).toHaveBeenCalledWith({ vendor_id: "vendor-1", source: "search" });
  });

  it("行の記録に続けて、同じ出店者・流入元で件数の表にも数える", async () => {
    await post({ shopId: 1005, source: "search" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("increment_shop_interest", { p_vendor_id: "vendor-1", p_source: "search" });
  });

  it("件数の表への書き込みが失敗しても、応答は { ok: true } のまま", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ error: { message: "boom" } });
    let res = await post({ shopId: 1005, source: "map" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    rpc.mockRejectedValue(new Error("network"));
    res = await post({ shopId: 1005, source: "map" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(insertView).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it("行の記録が失敗したら 500 で、件数の表には数えない", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    insertView.mockResolvedValue({ error: { message: "boom" } });
    expect((await post({ shopId: 1005, source: "map" })).status).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("計測を止めているときは、どちらにも書かない", async () => {
    collectionEnabled.mockResolvedValue(false);
    const res = await post({ shopId: 1005, source: "map" });
    expect(await res.json()).toEqual({ ok: true, skipped: true });
    expect(insertView).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("流入元が3つ以外なら direct にする", async () => {
    await post({ shopId: 1005, source: "twitter" });
    expect(insertView).toHaveBeenCalledWith({ vendor_id: "vendor-1", source: "direct" });
    expect(rpc).toHaveBeenCalledWith("increment_shop_interest", { p_vendor_id: "vendor-1", p_source: "direct" });
  });

  it("店舗のメンバーが自分のお店を開いた分は数えない（応答は同じ）。アカウントの ID が店舗の ID と違っても同じ", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "member-account-9" } } });
    isMember = true;
    const res = await post({ shopId: 1005, source: "map" });
    expect(await res.json()).toEqual({ ok: true });
    expect(insertView).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ログインしていても、その店舗のメンバーでなければ数える（アカウントの ID が店舗の ID と同じ値でも、メンバーでなければ除かない）", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "vendor-1" } } });
    isMember = false;
    await post({ shopId: 1005, source: "map" });
    expect(insertView).toHaveBeenCalledWith({ vendor_id: "vendor-1", source: "map" });
  });

  describe("続けて開いた 2 店の組（prevShopId）", () => {
    const vendorsByShop: Record<number, string> = { 1005: "vendor-1", 1003: "vendor-3", 1007: "vendor-1" };
    const pairCalls = () => rpc.mock.calls.filter(([fn]) => fn === "increment_shop_pair_weekly");
    const pairLimitKeys = () =>
      rateLimited.mock.calls
        .map(([, opts]) => opts as { bucket: string; keySuffix?: string })
        .filter((opts) => opts.bucket === "analytics-shop-pair")
        .map((opts) => opts.keySuffix);

    beforeEach(() => {
      publicVendor.mockImplementation(async (shopId: number) => ({ data: vendorsByShop[shopId] ? { id: vendorsByShop[shopId] } : null }));
    });

    it("前のお店も同じ判定で出店者を決め、2 つの出店者で組を数える", async () => {
      const res = await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(await res.json()).toEqual({ ok: true });
      expect(insertView).toHaveBeenCalledWith({ vendor_id: "vendor-1", source: "map" });
      expect(rpc).toHaveBeenCalledWith("increment_shop_pair_weekly", { p_vendor_x: "vendor-3", p_vendor_y: "vendor-1" });
    });

    it("前のお店が無い・範囲外・整数でない・今と同じ・出店者が決まらないなら、組は数えず閲覧は数える（400 にしない）", async () => {
      for (const prevShopId of [undefined, null, 0, MAX_PUBLIC_VENDOR_ID + 1, 1.5, "1003", 1005, 5, 1009]) {
        insertView.mockClear();
        const res = await post({ shopId: 1005, source: "map", prevShopId });
        expect(res.status).toBe(200);
        expect(insertView).toHaveBeenCalledTimes(1);
      }
      expect(pairCalls()).toHaveLength(0);
    });

    it("前のお店が同じ出店者なら組は数えない", async () => {
      await post({ shopId: 1005, source: "map", prevShopId: 1007 });
      expect(pairCalls()).toHaveLength(0);
    });

    it("店舗のメンバーが自分のお店を開いたら、閲覧も組も数えない", async () => {
      getUser.mockResolvedValue({ data: { user: { id: "member-account-9" } } });
      isMember = true;
      await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(insertView).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    });

    it("メンバーが自分のお店から別のお店へ移った組は数えない（今のお店の閲覧は数える）", async () => {
      getUser.mockResolvedValue({ data: { user: { id: "member-account-9" } } });
      memberOf = ["vendor-3"];
      await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(insertView).toHaveBeenCalledWith({ vendor_id: "vendor-1", source: "map" });
      expect(pairCalls()).toHaveLength(0);
    });

    it("同じ IP から同じ組を数えすぎたら、組だけ数えない（429 にしない）", async () => {
      rateLimited.mockImplementation(async (_request: Request, { bucket }: { bucket: string }) =>
        bucket === "analytics-shop-pair" ? new Response(null, { status: 429 }) : null
      );
      const res = await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(res.status).toBe(200);
      expect(insertView).toHaveBeenCalledTimes(1);
      expect(pairCalls()).toHaveLength(0);
      // 組の向きを問わず、同じキーで数える
      const pairKeys = pairLimitKeys();
      rateLimited.mockClear();
      await post({ shopId: 1003, source: "map", prevShopId: 1005 });
      const reversedKeys = pairLimitKeys();
      expect(pairKeys).toEqual(["1003-1005"]);
      expect(reversedKeys).toEqual(["1003-1005"]);
    });

    it("組の計測（shopPairs）を止めているときは、閲覧だけ数える", async () => {
      collectionEnabled.mockImplementation(async (key: string) => key !== "shopPairs");
      await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(insertView).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith("increment_shop_interest", { p_vendor_id: "vendor-1", p_source: "map" });
      expect(pairCalls()).toHaveLength(0);
    });

    it("組の書き込みが失敗しても、応答は { ok: true } のまま", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      rpc.mockImplementation(async (fn: string) => (fn === "increment_shop_pair_weekly" ? { error: { message: "boom" } } : { error: null }));
      let res = await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });

      rpc.mockImplementation(async (fn: string) => {
        if (fn === "increment_shop_pair_weekly") throw new Error("network");
        return { error: null };
      });
      res = await post({ shopId: 1005, source: "map", prevShopId: 1003 });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(insertView).toHaveBeenCalledTimes(2);
      consoleError.mockRestore();
    });
  });
});
