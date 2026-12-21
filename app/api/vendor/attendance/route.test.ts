import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  auth: vi.fn(), options: vi.fn(), db: vi.fn(), from: vi.fn(), upsert: vi.fn(),
  maps: vi.fn(), markets: vi.fn(),
}));
vi.mock("@/lib/vendor/shopContext.server", () => ({ requireVendorContext: m.auth }));
vi.mock("@/lib/market/attendance.server", () => ({ nextAttendanceOccurrences: m.options }));
vi.mock("@/lib/supabase/adminClient", () => ({ createTypedAdminClient: m.db }));
vi.mock("@/lib/market/publicMarkets.server", () => ({ readPublicMarkets: m.markets }));
vi.mock("@/app/(public)/map/services/shopCache", () => ({ fetchPublicShopData: m.maps }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: async () => null }));
import { GET, PUT } from "./route";

const marketId = "12345678-1234-4234-a234-123456789abc";
const date = "2026-12-27";
const row = { marketId, marketSlug: "nichiyo", marketName: "日曜市", date, marketStatus: "open" };
let dates: string[];

function put(data: object, origin = "http://localhost") {
  return PUT(new Request("http://localhost/api/vendor/attendance", {
    method: "PUT", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(data),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-26T00:00:00+09:00"));
  dates = [];
  m.auth.mockResolvedValue({ ok: true, vendorId: "own", user: { id: "staff" } });
  m.options.mockResolvedValue(new Map([[marketId, row]]));
  m.db.mockReturnValue({ from: m.from });
  m.markets.mockResolvedValue([{ id: marketId, slug: "nichiyo", weekday: 0 }]);
  m.maps.mockResolvedValue({ shops: [{ vendorId: "own", marketId }] });
  m.upsert.mockResolvedValue({ error: null });
  m.from.mockImplementation((table: string) => table === "vendors"
    ? { select: () => ({ eq: () => ({ single: async () => ({ data: { closed_dates: dates } }) }) }) }
    : {
      select: () => ({ eq: () => ({ in: () => ({ gte: () => ({ lte: async () => ({ data: [] }) }) }) }) }),
      upsert: m.upsert,
      });
});
afterEach(() => vi.useRealTimers());

describe("出店確認API", () => {
  it("店舗情報を編集できる本人の開催回だけを返し、初期表示は未確認", async () => {
    const res = await GET();
    expect(m.auth).toHaveBeenCalledWith({ permission: "store_edit" });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ options: [{ marketId, date, response: null, canAttend: true }] });
  });

  it("前日に確認し、本文に他の店舗を指定されても所属店舗だけを書く", async () => {
    expect((await put({ marketId, date, willAttend: true, vendorId: "other" })).status).toBe(200);
    expect(m.upsert).toHaveBeenCalledWith(
      { vendor_id: "own", market_id: marketId, market_date: date, will_attend: true, confirmed_at: "2026-12-25T15:00:00.000Z" },
      { onConflict: "vendor_id,market_id,market_date" },
    );
  });

  it("曜日外の特別開催は、その日付の公開配置がある店舗だけが登録できる", async () => {
    const date = "2026-12-26";
    m.options.mockResolvedValue(new Map([[marketId, { ...row, date, marketStatus: "special" }]]));
    m.maps.mockImplementation(async (_locale, input) => {
      const selection = await input;
      return { shops: [{ vendorId: "own", marketId, assignmentMarketDate: selection.occurrenceDates?.get(marketId) ?? row.date }] };
    });
    expect(await (await GET()).json()).toMatchObject({ options: [{ date, canAttend: true }] });
    expect((await put({ marketId, date, willAttend: true })).status).toBe(200);
    m.maps.mockResolvedValueOnce({ shops: [{ vendorId: "own", marketId, assignmentMarketDate: row.date }] });
    expect((await put({ marketId, date, willAttend: true })).status).toBe(409);
    expect(m.upsert).toHaveBeenCalledTimes(1);
  });

  it("休み・開催中止・配置なし・期間外では確認できない", async () => {
    const data = { marketId, date, willAttend: true };
    dates = [date];
    expect((await put(data)).status).toBe(409);
    dates = [];
    m.options.mockResolvedValueOnce(new Map([[marketId, { ...row, marketStatus: "cancelled" }]]));
    expect((await put(data)).status).toBe(409);
    m.maps.mockResolvedValueOnce({ shops: [] });
    expect((await put(data)).status).toBe(409);
    expect((await put({ ...data, date: "2027-01-03" })).status).toBe(409);
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("他オリジン・権限不足は保存しない", async () => {
    expect((await put({ marketId, date, willAttend: true }, "https://outside.invalid")).status).toBe(403);
    m.auth.mockResolvedValueOnce({ ok: false, response: new Response(null, { status: 403 }) });
    expect((await put({ marketId, date, willAttend: true })).status).toBe(403);
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("欠席の申告は本人の開催回に保存し、後から同じ行を出店へ変更できる", async () => {
    expect((await put({ marketId, date, willAttend: false })).status).toBe(200);
    expect((await put({ marketId, date, willAttend: true })).status).toBe(200);
    expect(m.upsert.mock.calls.map(([data]) => [data.vendor_id, data.market_date, data.will_attend]))
      .toEqual([["own", date, false], ["own", date, true]]);
  });

  it("休み登録済みの店は欠席の回答だけ登録できる", async () => {
    dates = [date];
    expect((await put({ marketId, date, willAttend: false })).status).toBe(200);
    expect((await put({ marketId, date, willAttend: true })).status).toBe(409);
    expect(m.upsert).toHaveBeenCalledTimes(1);
  });
});
