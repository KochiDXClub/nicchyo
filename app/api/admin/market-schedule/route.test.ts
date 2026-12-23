import { beforeEach, describe, expect, it, vi } from "vitest";
const guard = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => vi.fn());
const rollout = vi.hoisted(() => vi.fn());
const target = vi.hoisted(() => vi.fn());
vi.mock("@/lib/market-schedule/markets.server", () => ({ readScheduleVisibility: rollout, marketOfScheduleTarget: target }));
const readData = vi.hoisted(() => vi.fn());
const readVendor = vi.hoisted(() => vi.fn());
vi.mock("@/lib/market-schedule/read.server", () => ({ readScheduleData: readData, readVendorPlaces: readVendor }));
vi.mock("@/lib/auth/requireAdminApi", () => ({ requireAdminApi: auth }));
vi.mock("@/lib/admin/shopApiGuard", () => ({ guardAdminWrite: guard, UUID_RE: /^[0-9a-f-]{36}$/i }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: vi.fn() }));
vi.mock("@/app/(public)/map/services/shopCache", () => ({ revalidatePublicShops: vi.fn() }));
import { GET, POST } from "./route";
const loc = "11111111-1111-4111-8111-111111111111", vendor = "22222222-2222-4222-8222-222222222222", market = "33333333-3333-4333-8333-333333333333";
const sunday = { places: [], market: { id: market } };
const request = () => new Request("https://example.test", { method: "POST" });
beforeEach(() => { vi.clearAllMocks(); target.mockResolvedValue(market); guard.mockResolvedValue({ ctx: { adminClient: { rpc }, user: { id: "admin" }, role: "admin", ip: null }, body: { marketId: market, action: "addMembership", locationId: loc, vendorId: vendor, start: "2026-11-01", confirmed: false, seenCount: null } }); });
describe("出店予定API", () => {
  it("地図用の公開設定は認可後だけ返し、取得失敗を未公開と扱わない", async () => {
    const get = () => GET(new Request("https://example.test/?map=1"));
    auth.mockResolvedValueOnce({ error: new Response(null, { status: 403 }) });
    expect((await get()).status).toBe(403);
    expect(rollout).not.toHaveBeenCalled();
    auth.mockResolvedValue({ adminClient: {} });
    readData.mockResolvedValue(sunday);
    rollout.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error());
    expect(await (await get()).json()).toEqual({ ...sunday, enabled: false });
    expect((await get()).status).toBe(500);
  });
  it("現場登録では対象店舗の配置履歴だけを要求する", async () => {
    auth.mockResolvedValue({ adminClient: { marker: true } }); readVendor.mockResolvedValue({ places: [] });
    const response = await GET(new Request(`https://example.test/?vendor=${vendor}`));
    expect(response.status).toBe(200);
    expect(readVendor).toHaveBeenCalledWith(expect.anything(), vendor);
    expect(readData).not.toHaveBeenCalled();
  });
  it("不正な店舗IDでの絞り込みを拒否する", async () => {
    auth.mockResolvedValue({ adminClient: {} });
    expect((await GET(new Request("https://example.test/?vendor=invalid"))).status).toBe(400);
    expect(readData).not.toHaveBeenCalled();
  });
  it("指定した市だけを読み、場所のリンクはその場所の市を開く。存在しない市は404", async () => {
    auth.mockResolvedValue({ adminClient: {} }); readData.mockResolvedValue(sunday);
    await GET(new Request(`https://example.test/?market=${vendor}`));
    expect(readData).toHaveBeenLastCalledWith(expect.anything(), { marketId: vendor });
    await GET(new Request(`https://example.test/?location=${loc}`));
    expect(readData).toHaveBeenLastCalledWith(expect.anything(), { marketId: market });
    expect((await GET(new Request("https://example.test/?market=mokuyo"))).status).toBe(400);
    readData.mockResolvedValue({ places: [] });
    expect((await GET(new Request(`https://example.test/?market=${loc}`))).status).toBe(404);
  });
  it("市の指定が無い保存と、選んでいる市と違う場所への保存を拒否する", async () => {
    const value = await guard();
    target.mockResolvedValueOnce(loc);
    expect((await POST(request())).status).toBe(409);
    delete value.body.marketId; guard.mockResolvedValue(value);
    expect((await POST(request())).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("市の判定には保存に使う対象だけを渡し、余分な場所IDを使わない", async () => {
    const value = await guard();
    for (const [body, used] of [
      [{ action: "endMembership", membershipId: vendor, end: "2026-12-27", expectedStart: "2026-11-01" }, { membershipId: vendor }],
      [{ action: "voidRule", ruleId: vendor, expectedEnd: null }, { ruleId: vendor }],
    ] as const) {
      guard.mockResolvedValue({ ...value, body: { ...body, marketId: market, locationId: loc } });
      target.mockResolvedValue(null);
      expect((await POST(request())).status).toBe(409);
      expect(target.mock.lastCall?.[1]).toEqual(used);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("認可エラーならDBへ書き込まない", async () => { guard.mockResolvedValue({ error: new Response(null, { status: 401 }) }); expect((await POST(request())).status).toBe(401); expect(rpc).not.toHaveBeenCalled(); });
  it("他店舗がいる場合は確認を求め、DBの件数を返す", async () => { rpc.mockResolvedValue({ data: { status: "confirmation_required", count: 2 }, error: null }); const res = await POST(request()); expect(res.status).toBe(409); expect(await res.json()).toMatchObject({ needsConfirmation: true, count: 2 }); });
  it("古い画面からの上書きを拒否する", async () => { rpc.mockResolvedValue({ data: { status: "stale" }, error: null }); const res = await POST(request()); expect(res.status).toBe(409); expect((await res.json()).error).toContain("別の画面"); });
  it("実在しない日付を拒否する", async () => { const value = await guard(); value.body.start = "2026-02-30"; guard.mockResolvedValue(value); expect((await POST(request())).status).toBe(400); expect(rpc).not.toHaveBeenCalled(); });
  it("確認された登録を、確認時点の件数とともにDBへ渡す", async () => { const value = await guard(); value.body.confirmed = true; value.body.seenCount = 2; guard.mockResolvedValue(value); rpc.mockResolvedValue({ data: { status: "ok", vendorNumber: 3 }, error: null }); const res = await POST(request()); expect(res.status).toBe(200); expect(rpc).toHaveBeenCalledWith("add_market_place_membership", expect.objectContaining({ p_confirm: true, p_seen_count: 2 })); });
});
